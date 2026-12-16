###############################################################################
# Stage 1: Install PHP dependencies (no-dev, optimized)
###############################################################################
FROM composer:2 AS composer

WORKDIR /var/www/html

COPY composer.json composer.lock ./
RUN composer install --no-interaction --no-dev --prefer-dist --no-autoloader --no-scripts --ignore-platform-reqs

###############################################################################
# Stage 2: Build frontend assets
###############################################################################
FROM php:8.5.13-cli-alpine AS assets

RUN apk add --no-cache nodejs npm

WORKDIR /var/www/html

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
COPY --from=composer /var/www/html/vendor ./vendor
COPY --from=composer /usr/bin/composer /usr/bin/composer
RUN mkdir -p storage/framework/views storage/framework/cache storage/framework/sessions bootstrap/cache
RUN cp .env.example .env
RUN composer dump-autoload --no-dev --no-scripts
RUN php artisan package:discover --ansi
RUN npm run build
RUN npm prune --omit=dev

###############################################################################
# Stage 3: Final production image — FrankenPHP (PHP 8.5.13)
###############################################################################
FROM dunglas/frankenphp:1.14.1-php8.5.13 AS production

RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Install PHP extensions
RUN install-php-extensions \
    pdo_mysql \
    intl \
    gd \
    zip \
    pcntl \
    bcmath \
    opcache \
    redis \
    soap \
    sockets

# Production opcache config
RUN { \
    echo "opcache.enable=1"; \
    echo "opcache.memory_consumption=256"; \
    echo "opcache.max_accelerated_files=20000"; \
    echo "opcache.validate_timestamps=0"; \
} > /usr/local/etc/php/conf.d/opcache.ini

WORKDIR /app

# Copy application code
COPY --chown=www-data:www-data . .

# Copy vendor from composer stage
COPY --chown=www-data:www-data --from=composer /var/www/html/vendor ./vendor

# Copy built assets from assets stage
COPY --chown=www-data:www-data --from=assets /var/www/html/public/build ./public/build

# Regenerate optimized autoloader now that app code is present
COPY --from=composer /usr/bin/composer /usr/bin/composer
RUN composer dump-autoload --no-dev --optimize --no-scripts

# Ensure storage and bootstrap/cache are writable
RUN mkdir -p storage/app/public storage/framework/cache storage/framework/sessions storage/framework/views bootstrap/cache \
    && chown -R www-data:www-data storage bootstrap/cache

# Entrypoint: bootstrap Laravel caches then hand off to FrankenPHP
RUN <<'ENTRYPOINT'
cat > /usr/local/bin/entrypoint.sh <<'SCRIPT'
#!/bin/bash
set -e

# Always build .env from example, then stamp in values from container environment.
# This ensures config:cache picks up the correct secrets regardless of .env.example defaults.
cp .env.example .env
php -r '
$lines = file(".env", FILE_IGNORE_NEW_LINES);
$format = function ($val) {
    if (preg_match("/[\s#\"\x27]/", $val) || str_contains($val, "\n") || str_contains($val, "\r")) {
        return "\"" . str_replace(["\\", "\"", "\n", "\r"], ["\\\\", "\\\"", "\\n", "\\r"], $val) . "\"";
    }
    return $val;
};
$seen = [];
$result = [];
foreach ($lines as $line) {
    $trimmed = trim($line);
    if ($trimmed === "" || str_starts_with($trimmed, "#")) {
        $result[] = $line;
        continue;
    }
    if (preg_match("/^([A-Za-z0-9_]+)=(.*)$/", $line, $matches)) {
        $key = $matches[1];
        $val = getenv($key);
        if ($val !== false) {
            $result[] = $key . "=" . $format($val);
        } else {
            $result[] = $line;
        }
        $seen[$key] = true;
    } else {
        $result[] = $line;
    }
}
$alwaysCheck = [
    "APP_NAME","APP_ENV","APP_KEY","APP_DEBUG","APP_URL",
    "DB_CONNECTION","DB_HOST","DB_PORT","DB_DATABASE","DB_USERNAME","DB_PASSWORD",
    "DB_HOST2","DB_PORT2","DB_DATABASE2","DB_USERNAME2","DB_PASSWORD2",
    "REDIS_CLIENT","REDIS_HOST","REDIS_PORT","REDIS_PASSWORD",
    "CACHE_STORE","QUEUE_CONNECTION","SESSION_DRIVER","BROADCAST_CONNECTION",
    "FILESYSTEM_DISK",
];
foreach ($alwaysCheck as $key) {
    if (!isset($seen[$key])) {
        $val = getenv($key);
        if ($val !== false) {
            $result[] = $key . "=" . $format($val);
        }
    }
}
file_put_contents(".env", implode(PHP_EOL, $result) . PHP_EOL);
'

php artisan package:discover --ansi
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan event:cache

if [ $# -gt 0 ]; then
    exec "$@"
fi

exec frankenphp php-server --listen :80 --root /app/public
SCRIPT
chmod +x /usr/local/bin/entrypoint.sh
ENTRYPOINT

EXPOSE 80

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
