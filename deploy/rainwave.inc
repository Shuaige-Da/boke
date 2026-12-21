# Include inside the HTTPS server block. Unrelated static routes stay in the host config.
gzip on;
gzip_vary on;
gzip_min_length 1024;
gzip_types text/css application/javascript text/javascript application/json;
root /opt/rainwave-web/current/frontend/public;
location ^~ /assets/build/ {
    try_files $uri =404;
    add_header Cache-Control "public, max-age=31536000, immutable";
    add_header X-Content-Type-Options nosniff always;
}
location ~ ^/(assets|vendor)/ {
    try_files $uri =404;
    expires 1d;
    add_header X-Content-Type-Options nosniff always;
}
location = /favicon.ico { return 302 /assets/actors/cat.webp; }
location = /blog { return 302 "/#home"; }
location = /manage { return 302 "/#admin"; }
location ~ ^/blog/post/([^/]+)/?$ { return 302 "/#post/$1"; }
location ~ ^/(articles|messages|links)/?$ { return 302 "/#$1"; }
location / {
    limit_req zone=rainwave_general burst=40 nodelay;
    limit_req_status 429;
    limit_conn rainwave_per_ip 16;
    client_max_body_size 2m;
    location ^~ /api/admin/upload/ {
        client_max_body_size 257m;
        proxy_pass http://127.0.0.1:8731;
    }
    location = /api/admin/import {
        client_max_body_size 4m;
        proxy_pass http://127.0.0.1:8731;
    }
    proxy_pass http://127.0.0.1:8731;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 120s;
    proxy_request_buffering on;
    proxy_buffering off;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header X-Frame-Options SAMEORIGIN always;
}
