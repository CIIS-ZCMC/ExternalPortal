<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ExternalEmployeeApplication extends Model
{
    protected $table = 'external_employee_applications';

    protected $connection = 'external_employees';

    protected $fillable = [
        'external_employee_id',
        'dtr_date',
        'application_type',
        'custom_label',
    ];

    /**
     * Predefined Day Application types for ExternalPortal DTR printing.
     */
    public const TYPES = [
        'official_time' => [
            'key' => 'official_time',
            'label' => 'Official Time',
            'print_label' => 'Official Time ( OT )',
            'badge' => 'OT',
            'color' => '#0f766e',
            'border_color' => '#115e59',
        ],
        'official_business' => [
            'key' => 'official_business',
            'label' => 'Official Business',
            'print_label' => 'Official Business ( OB )',
            'badge' => 'OB',
            'color' => '#1d4ed8',
            'border_color' => '#1e40af',
        ],
        'vacation_leave' => [
            'key' => 'vacation_leave',
            'label' => 'Vacation Leave',
            'print_label' => 'Leave (Vacation Leave)',
            'badge' => 'VL',
            'color' => '#7c3aed',
            'border_color' => '#6d28d9',
        ],
        'sick_leave' => [
            'key' => 'sick_leave',
            'label' => 'Sick Leave',
            'print_label' => 'Leave (Sick Leave)',
            'badge' => 'SL',
            'color' => '#be123c',
            'border_color' => '#9f1239',
        ],
        'forced_leave' => [
            'key' => 'forced_leave',
            'label' => 'Forced Leave',
            'print_label' => 'Leave (Forced Leave)',
            'badge' => 'FL',
            'color' => '#b45309',
            'border_color' => '#92400e',
        ],
        'special_privilege_leave' => [
            'key' => 'special_privilege_leave',
            'label' => 'Special Privilege Leave',
            'print_label' => 'Leave (Special Privilege Leave)',
            'badge' => 'SPL',
            'color' => '#a21caf',
            'border_color' => '#86198f',
        ],
        'cto' => [
            'key' => 'cto',
            'label' => 'Compensatory Time Off',
            'print_label' => 'Compensatory Time Off ( C T O )',
            'badge' => 'CTO',
            'color' => '#0369a1',
            'border_color' => '#075985',
        ],
        'custom' => [
            'key' => 'custom',
            'label' => 'Other / Custom',
            'print_label' => '',
            'badge' => 'CUSTOM',
            'color' => '#475569',
            'border_color' => '#334155',
        ],
    ];

    public static function typeList(): array
    {
        return array_values(self::TYPES);
    }

    public static function validKeys(): array
    {
        return array_keys(self::TYPES);
    }

    public static function getMeta(string $type): array
    {
        return self::TYPES[$type] ?? self::TYPES['custom'];
    }

    public function getPrintLabelAttribute(): string
    {
        if ($this->application_type === 'custom') {
            return trim((string) $this->custom_label) ?: 'Application';
        }

        $meta = self::getMeta($this->application_type);

        return $meta['print_label'] ?: $meta['label'];
    }

    public function getCalendarLabelAttribute(): string
    {
        if ($this->application_type === 'custom') {
            return trim((string) $this->custom_label) ?: 'Custom Application';
        }

        $meta = self::getMeta($this->application_type);

        return $meta['label'];
    }
}
