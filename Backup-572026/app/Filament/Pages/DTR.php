<?php

namespace App\Filament\Pages;

use App\Livewire\DTRView;
use App\Livewire\FilterWidget;
use BackedEnum;
use Filament\Pages\Page;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Concerns\InteractsWithTable;
use Filament\Tables\Contracts\HasTable;
use Illuminate\Contracts\Support\Htmlable;
use Illuminate\Support\Facades\Auth;

class DTR extends Page implements HasTable
{
    use InteractsWithTable;

    protected string $view = 'filament.pages.d-t-r';

    protected static ?string $title = 'My Daily Time Record';

    protected static ?string $navigationLabel = 'My DTR';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::CalendarDays;

    protected static ?int $navigationSort = 1;

    public function getSubheading(): string|Htmlable|null
    {
        $hour = now()->hour;
        $name = Auth::user()->name;

        $greeting = $hour < 12
            ? 'Good Morning'
            : ($hour < 18 ? 'Good Afternoon' : 'Good Evening');

        return "$greeting, $name! 👋";
    }

    protected function getHeaderActions(): array
    {
        return [];
    }

    public function getHeaderWidgets(): array
    {
        return [
            FilterWidget::class,
            DTRView::class,
        ];
    }
}
