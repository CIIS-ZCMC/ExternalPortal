<?php

use App\Helpers\DtrToken;
use App\Http\Controllers\Auth\TwoFactorLoginController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\GoogleController;
use App\Http\Controllers\MailController;
use App\Http\Controllers\ScheduleCalendarController;
use App\Http\Controllers\Settings\TwoFactorSettingsController;
use App\Http\Mailer\MailConfig;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return redirect()->route('portal.login');
});

Route::get('/portal/dtr', fn () => redirect('/portal/d-t-r'));

Route::get('/portal/login', [AuthController::class, 'loginPage'])->name('portal.login');
Route::get('/portal/auth/login', fn () => redirect()->route('portal.login'))->name('filament.portal.auth.login');

Route::get('/portal/register', [AuthController::class, 'registerPage'])->name('portal.register');
Route::get('login', fn () => redirect()->route('portal.login'))->name('login');
Route::post('login', [AuthController::class, 'login'])->name('login.submit');
Route::post('register', [AuthController::class, 'register'])->name('register');

Route::get('/portal/forgot-password', [AuthController::class, 'forgotPasswordPage'])->name('portal.forgotPassword');
Route::post('/portal/forgot-password', [MailController::class, 'sendResetPassword'])->name('portal.forgotPassword.submit');
Route::get('/portal/reset-password', [AuthController::class, 'resetPasswordPage'])->name('portal.resetPassword');

Route::post('/portal/save-password', [AuthController::class, 'savePassword'])->name('portal.savePassword');

Route::get('/sendConfirmation', [MailController::class, 'sendConfirmation'])->name('portal.sendConfirmation');

Route::get('/activate', [AuthController::class, 'activate'])->name('portal.activate');

Route::get('/checkEmail', [AuthController::class, 'checkEmail'])->name('portal.checkEmail');

Route::get('/expire', [AuthController::class, 'expire'])->name('portal.expire');
Route::get('/AccountActivated', [AuthController::class, 'AccountActivated'])->name('portal.AccountActivated');

Route::get('/successful', [AuthController::class, 'successful'])->name('portal.successful');

Route::get('/admin/login', [AuthController::class, 'adminLogin'])->name('admin.login');
Route::post('/admin/signin', [AuthController::class, 'AdminSignin'])->name('admin.signin');

// Two-Factor Authentication Challenge (Login Step 2)
Route::get('/two-factor-challenge', [TwoFactorLoginController::class, 'showChallenge'])->name('2fa.challenge');
Route::post('/two-factor-challenge', [TwoFactorLoginController::class, 'verifyChallenge'])->name('2fa.verify');

// Two-Factor Authentication Settings (Enrollment & Management)
Route::prefix('settings/2fa')->name('settings.2fa.')->group(function () {
    Route::post('/enroll', [TwoFactorSettingsController::class, 'enroll'])->name('enroll');
    Route::post('/activate', [TwoFactorSettingsController::class, 'activate'])->name('activate');
    Route::post('/disable', [TwoFactorSettingsController::class, 'disable'])->name('disable');
    Route::get('/status', [TwoFactorSettingsController::class, 'status'])->name('status');
});

Route::controller(GoogleController::class)->group(function () {
    Route::get('/auth/google', 'redirectToGoogle')->name('auth.google');
    Route::get('/auth/google/callback', 'handleGoogleCallback')->name('auth.google.callback');
    Route::get('/notFound', 'notFound')->name('google.notFound');
});

Route::get('/dtr/download/{token}', function ($token) {
    $payload = Cache::get('dtr_download_'.$token);

    if (! $payload) {
        abort(403, 'Invalid or expired request.');
    }

    $biometric_id = $payload['biometric_id'] ?? null;
    $year = $payload['year'] ?? null;
    $month = $payload['month'] ?? null;

    if (! $biometric_id || ! $year || ! $month) {
        abort(403, 'Invalid request.');
    }

    try {
        $url = config('app.dtr_api_url')."/api/dtr/download/{$biometric_id}/{$year}/{$month}?refresh=1&token=".DtrToken::generate();
        $response = Http::timeout(10)->connectTimeout(4)->get($url);

        if (! $response->successful()) {
            abort(404, 'DTR report not found on the attendance server.');
        }

        return response($response->body(), 200, [
            'Content-Type' => $response->header('Content-Type') ?? 'application/octet-stream',
        ]);
    } catch (Throwable $e) {
        abort(503, 'Attendance server is currently unreachable. Please try again later.');
    }
})->name('dtr.download');

Route::get('/test-email', function () {
    $mail = new MailConfig;

    $result = $mail->send([
        'To_receiver' => 'reenjie17@gmail.com',
        'Receiver_Name' => 'Test User',
        'Subject' => 'Test Email from External Portal',
        'Body' => '<h3>Hello!</h3><p>This is a test email from the ZCMC External Portal.</p>',
    ]);

    if ($result === true) {
        return response()->json(['success' => true, 'message' => 'Email sent successfully.']);
    }

    return response()->json(['success' => false, 'message' => 'Email failed to send.', 'error' => $result]);
});

Route::controller(ScheduleCalendarController::class)->prefix('portal-api/schedules')->name('portal.schedules.')->group(function () {
    Route::get('/events', 'getEvents')->name('events');
    Route::post('/store', 'store')->name('store');
    Route::post('/update-drop-resize', 'updateDropResize')->name('updateDropResize');
    Route::put('/update/{id}', 'update')->name('update');
    Route::delete('/destroy/{id?}', 'destroy')->name('destroy');
    Route::post('/clear-all', 'clearAll')->name('clearAll');

    Route::post('/applications/store', 'storeApplication')->name('applications.store');
    Route::post('/applications/update-drop-resize', 'updateApplicationDropResize')->name('applications.updateDropResize');
    Route::put('/applications/update/{id}', 'updateApplication')->name('applications.update');
    Route::delete('/applications/destroy/{id?}', 'destroyApplication')->name('applications.destroy');
});
