"""从文件系统建立只读索引，外部文件不改名，也不写入上传分片表。"""

import hashlib
import os
import stat
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from fastapi import HTTPException
from fastapi.responses import FileResponse


def regular(info):
    return stat.S_ISREG(info.st_mode) and info.st_nlink == 1


class CheckedDownload(FileResponse):
    # 校验实际打开的文件，防止检查路径后、开始发送前文件被替换。保留框架的 Range 支持。
    @asynccontextmanager
    async def _open_file(self):
        async with super()._open_file() as (stream, info):
            if (
                not regular(info)
                or not os.path.samestat(self.stat_result, info)
                or (
                    self.stat_result.st_size != info.st_size
                    or self.stat_result.st_mtime_ns != info.st_mtime_ns
                )
            ):
                raise HTTPException(409, "文件已变更，请刷新列表")
            yield stream, info


def disk_id(relative, info):
    # 路径和版本都参与标识，避免用旧列表删除同名的新文件。
    version = (
        info.st_dev,
        info.st_ino,
        info.st_size,
        info.st_mtime_ns,
        info.st_ctime_ns,
    )
    key = os.fsencode(relative) + repr(version).encode()
    return "disk-" + hashlib.sha256(key).hexdigest()


def scan(root, uploads, part_size):
    entries, index, errors = [], {}, []
    for folder, dirs, names in os.walk(root, onerror=errors.append):
        parent = Path(folder)
        dirs[:] = [
            d
            for d in dirs
            if not (parent / d).is_symlink() and not (parent / d).is_junction()
        ]
        for name in names:
            path = parent / name
            try:
                str(path).encode("utf-8")
                info = path.lstat()
                if not regular(info):
                    continue
                if parent == root and name in uploads:
                    row = uploads[name]
                    entries.append(
                        dict(
                            row,
                            path=str(path),
                            external=False,
                            modified=info.st_mtime_ns,
                        )
                    )
                    continue
                relative = path.relative_to(root)
                key = disk_id(relative, info)
                count = (info.st_size + part_size - 1) // part_size
                modified = datetime.fromtimestamp(info.st_mtime, timezone.utc).strftime(
                    "%Y-%m-%d %H:%M:%S"
                )
                entries.append(
                    dict(
                        id=key,
                        name=name,
                        path=str(path),
                        relative=relative.as_posix(),
                        size=info.st_size,
                        created=modified,
                        parts=count,
                        received=count,
                        external=True,
                        readable=os.access(path, os.R_OK),
                        modified=info.st_mtime_ns,
                    )
                )
                index[key] = relative
            except FileNotFoundError:
                continue
            except (OSError, OverflowError, ValueError) as error:
                errors.append(error)
    entries.sort(key=lambda f: f.pop("modified"), reverse=True)
    return entries, index, len(errors)


def disk_file(root, index, file_id):
    relative = index.get(file_id)
    if relative is None:
        raise HTTPException(404, "文件已变更，请刷新列表")
    path = root / relative
    try:
        if path.resolve(strict=True) != path:
            raise HTTPException(404, "不能访问链接")
        info = path.lstat()
    except (OSError, RuntimeError):
        raise HTTPException(404, "文件已移除或无法访问") from None
    if not regular(info) or disk_id(relative, info) != file_id:
        raise HTTPException(409, "文件已变更，请刷新列表")
    return path, info


def unlink_disk_file(path, info):
    # 在 Linux 上按已打开的父目录删除，目录被移动或替换后不跟随新路径。
    if os.unlink in os.supports_dir_fd:
        parent = os.open(path.parent, os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            current = os.stat(path.name, dir_fd=parent, follow_symlinks=False)
            if not os.path.samestat(current, info) or not regular(current):
                raise HTTPException(409, "文件已变更，请刷新列表")
            os.unlink(path.name, dir_fd=parent)
        finally:
            os.close(parent)
    else:
        path.unlink()
