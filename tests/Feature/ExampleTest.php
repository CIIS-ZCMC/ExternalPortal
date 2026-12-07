<?php

namespace Tests\Feature;

// use Illuminate\Foundation\Testing\RefreshDatabase;
use App\Filament\AdministratorPanel\Resources\Administrators\Pages\ListAdministrators;
use App\Filament\AdministratorPanel\Resources\Administrators\Tables\AdministratorsTable;
use App\Filament\AdministratorPanel\Resources\Devices\Pages\ListDevices;
use App\Filament\AdministratorPanel\Resources\Devices\Tables\DevicesTable;
use App\Filament\Resources\Schedules\Pages\ListSchedules;
use App\Filament\Resources\Schedules\Tables\SchedulesTable;
use App\Livewire\DTRView;
use App\Livewire\FilterWidget;
use App\Models\Administrator;
use App\Models\CustomSchedule;
use App\Models\Devices;
use App\Models\ExternalEmployees;
use Filament\Tables\Table;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Livewire\Livewire;
use Tests\TestCase;

class ExampleTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $schema = Schema::connection('external_employees');

        if (! $schema->hasTable('external_employee_schedules')) {
            $schema->create('external_employee_schedules', function ($table) {
                $table->id();
                $table->unsignedBigInteger('external_employee_id');
                $table->date('dtr_date');
                $table->boolean('is_shifting')->default(false);
                $table->string('first_in')->nullable();
                $table->string('first_out')->nullable();
                $table->string('second_in')->nullable();
                $table->string('second_out')->nullable();
                $table->timestamps();
            });
        }

        if (! $schema->hasTable('external_employee_applications')) {
            $schema->create('external_employee_applications', function ($table) {
                $table->id();
                $table->unsignedBigInteger('external_employee_id');
                $table->date('dtr_date');
                $table->string('application_type', 50);
                $table->string('custom_label', 60)->nullable();
                $table->timestamps();
            });
        }
    }

    /**
     * A basic test example.
     */
    public function test_the_application_returns_a_successful_response(): void
    {
        $response = $this->get('/');
        $response->assertRedirect(route('portal.login'));

        $loginResponse = $this->get(route('portal.login'));
        $loginResponse->assertStatus(200);
    }

    public function test_administrators_table_columns(): void
    {
        $admin = new Administrator([
            'name' => 'Admin User',
            'username' => 'admin',
            'email' => 'admin@example.com',
            'role' => 1,
        ]);

        $table = AdministratorsTable::configure(
            Table::make(Livewire::new(ListAdministrators::class))
        );

        $roleColumn = $table->getColumn('role');
        $this->assertNotNull($roleColumn);
        $roleColumn->record($admin);
        $this->assertEquals('Super Administrator', $roleColumn->formatState($admin->role));
    }

    public function test_schedules_table_columns(): void
    {
        $schedule = new CustomSchedule([
            'is_shifting' => true,
        ]);

        $table = SchedulesTable::configure(
            Table::make(Livewire::new(ListSchedules::class))
        );

        $shiftColumn = $table->getColumn('is_shifting');
        $this->assertNotNull($shiftColumn);
        $shiftColumn->record($schedule);
        $this->assertEquals('Shifting', $shiftColumn->formatState($schedule->is_shifting));
    }

    public function test_devices_table_columns(): void
    {
        $device = new Devices([
            'device_name' => 'Main Gate Scanner',
            'ip_address' => '192.168.1.100',
            'for_attendance' => 1,
            'is_registration' => 0,
            'is_active' => 1,
        ]);

        $table = DevicesTable::configure(
            Table::make(Livewire::new(ListDevices::class))
        );

        $roleColumn = $table->getColumn('for_attendance');
        $this->assertNotNull($roleColumn);
        $roleColumn->record($device);
        $this->assertEquals('Attendance Terminal', $roleColumn->formatState($device->for_attendance));
    }

    public function test_dtr_view_handles_offline_api_gracefully(): void
    {
        $user = new ExternalEmployees([
            'first_name' => 'John',
            'last_name' => 'Doe',
            'biometric_id' => '8008',
            'email' => 'john@example.com',
        ]);
        $this->actingAs($user, 'external');

        Http::fake([
            '*' => function () {
                throw new ConnectionException('cURL error 7: Failed to connect to host');
            },
        ]);

        $dtrView = new DTRView;
        $dtrView->year = 2026;
        $dtrView->month = 9;

        $records = $dtrView->getDtrRecords();
        $this->assertTrue($records->isEmpty());

        $dtrView->refreshDtr();
        $this->assertTrue(true);
    }

    public function test_apply_filter_on_components(): void
    {
        $user = new ExternalEmployees([
            'id' => 1,
            'first_name' => 'John',
            'last_name' => 'Doe',
            'biometric_id' => '8008',
            'email' => 'john@example.com',
        ]);
        $this->actingAs($user, 'external');

        Livewire::test(FilterWidget::class)
            ->set('selectedMonth', 11)
            ->set('selectedYear', 2025)
            ->assertDispatched('applyFilter');

        Livewire::test(ListSchedules::class)
            ->dispatch('applyFilter', 11, 2025)
            ->assertSet('month', 11)
            ->assertSet('year', 2025);

        Livewire::test(DTRView::class)
            ->dispatch('applyFilter', 11, 2025)
            ->assertSet('month', 11)
            ->assertSet('year', 2025);
    }

    public function test_portal_pages_render_successfully(): void
    {
        $user = new ExternalEmployees([
            'first_name' => 'John',
            'last_name' => 'Doe',
            'biometric_id' => '8008',
            'email' => 'john.doe@example.com',
            'password' => bcrypt('password'),
            'email_verified_at' => now(),
        ]);
        $user->id = 1;
        $user->exists = true;
        $this->actingAs($user, 'external');

        $dtrResponse = $this->get('/portal/d-t-r');
        $dtrResponse->assertStatus(200);

        $schedulesResponse = $this->get('/portal/schedules');
        $schedulesResponse->assertStatus(200);
    }
}
