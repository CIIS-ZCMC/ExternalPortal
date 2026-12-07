<?php

namespace Tests\Feature;

use App\Http\Controllers\AuthController;
use App\Models\ExternalEmployees;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class LoginRateLimitTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        if (! Schema::hasTable('external_employees')) {
            Schema::create('external_employees', function ($table) {
                $table->id();
                $table->string('username')->nullable();
                $table->string('password')->nullable();
                $table->string('first_name')->nullable();
                $table->string('last_name')->nullable();
                $table->string('middle_name')->nullable();
                $table->string('ext_name')->nullable();
                $table->string('email')->nullable();
                $table->timestamp('email_verified_at')->nullable();
                $table->string('contact_number')->nullable();
                $table->text('address')->nullable();
                $table->string('agency')->nullable();
                $table->string('position')->nullable();
                $table->string('status')->nullable();
                $table->integer('biometric_id')->nullable();
                $table->boolean('is_2fa_enabled')->default(false);
                $table->timestamp('two_factor_confirmed_at')->nullable();
                $table->softDeletes();
                $table->timestamps();
            });
        }

        if (! Schema::connection('external_employees')->hasTable('administrators')) {
            Schema::connection('external_employees')->create('administrators', function ($table) {
                $table->id();
                $table->string('name')->nullable();
                $table->string('username')->nullable();
                $table->string('email')->nullable();
                $table->string('password')->nullable();
                $table->integer('role')->default(1);
                $table->boolean('is_2fa_enabled')->default(false);
                $table->timestamps();
            });
        }

        RateLimiter::clear('ratelimit_user|127.0.0.1');
    }

    public function test_failed_logins_trigger_temporary_cooldown_and_allow_sign_in_after_expiry_without_banning(): void
    {
        $employee = ExternalEmployees::create([
            'username' => 'ratelimit_user',
            'password' => Hash::make('correct-password'),
            'email' => 'ratelimit_user@example.com',
            'first_name' => 'Test',
            'last_name' => 'User',
            'biometric_id' => 99990,
            'status' => 'active',
            'email_verified_at' => now(),
            'is_2fa_enabled' => false,
        ]);

        for ($i = 0; $i < AuthController::MAX_LOGIN_ATTEMPTS - 1; $i++) {
            $response = $this->post(route('login.submit'), [
                'username' => 'ratelimit_user',
                'password' => 'wrong-password',
            ]);

            $response->assertRedirect(route('portal.login'));
            $response->assertSessionHas('error', 'Invalid username or password');
            $response->assertSessionMissing('lockout_seconds');
        }

        // 5th failed attempt triggers temporary cooldown
        $lockResponse = $this->post(route('login.submit'), [
            'username' => 'ratelimit_user',
            'password' => 'wrong-password',
        ]);

        $lockResponse->assertRedirect(route('portal.login'));
        $lockResponse->assertSessionHas('lockout_seconds');

        // User is NOT banned or soft-deleted
        $employee->refresh();
        $this->assertEquals('active', $employee->status);
        $this->assertNull($employee->deleted_at);

        // Blocked even with valid password during cooldown
        $duringLockout = $this->post(route('login.submit'), [
            'username' => 'ratelimit_user',
            'password' => 'correct-password',
        ]);

        $duringLockout->assertRedirect(route('portal.login'));
        $duringLockout->assertSessionHas('lockout_seconds');
        $this->assertGuest('external');

        // After cooldown expires, user can sign in again
        $this->travel(AuthController::LOGIN_LOCKOUT_SECONDS + 1)->seconds();

        $afterLockout = $this->post(route('login.submit'), [
            'username' => 'ratelimit_user',
            'password' => 'correct-password',
        ]);

        $afterLockout->assertRedirect('/portal');
        $this->assertAuthenticatedAs($employee, 'external');
    }
}
