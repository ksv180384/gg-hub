<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $groups = DB::table('permission_groups');
        $groupId = $groups->where('scope', 'guild')->where('slug', 'roster')->value('id')
            ?? DB::table('permission_groups')->insertGetId([
                'scope' => 'guild',
                'slug' => 'roster',
                'name' => 'Состав',
                'created_at' => now(),
                'updated_at' => now(),
            ]);

        foreach ([
            'manage-shadow-members' => 'Управлять теневыми участниками',
            'link-shadow-members' => 'Привязывать персонажей',
        ] as $slug => $name) {
            DB::table('permissions')->updateOrInsert(['scope' => 'guild', 'slug' => $slug], [
                'permission_group_id' => $groupId,
                'name' => $name,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        DB::table('permissions')->where('scope', 'guild')
            ->whereIn('slug', ['manage-shadow-members', 'link-shadow-members'])->delete();
    }
};
