<?php

use App\Providers\AppServiceProvider;
use App\Providers\Filament\AdministratorPanelPanelProvider;
use App\Providers\Filament\AdminPanelProvider;
use App\Providers\Filament\PortalPanelProvider;

return [
    AppServiceProvider::class,
    AdminPanelProvider::class,
    AdministratorPanelPanelProvider::class,
    PortalPanelProvider::class,
];
