<?php

namespace Database\Seeders;

use App\Models\Administrator;
use Illuminate\Database\Seeder;

class AdminUserseeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        Administrator::create([
            'name' => 'Administrator',
            'email' => 'admin@zcmc.com',
            'username' => 'administrator',
            'password' => bcrypt('4dm1n'),
        ]);
    }
}
