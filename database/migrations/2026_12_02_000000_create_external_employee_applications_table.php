<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::connection('external_employees')->create('external_employee_applications', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('external_employee_id');
            $table->date('dtr_date');
            $table->string('application_type', 50);
            $table->string('custom_label', 60)->nullable();
            $table->timestamps();

            $table->unique(['external_employee_id', 'dtr_date'], 'ext_emp_app_emp_date_unique');
            $table->index(['external_employee_id', 'dtr_date'], 'ext_emp_app_emp_date_idx');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::connection('external_employees')->dropIfExists('external_employee_applications');
    }
};
