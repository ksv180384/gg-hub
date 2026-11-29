<?php

namespace App\Core\Database;

use Illuminate\Database\Connectors\SQLiteConnector;
use PDO;

final class UnicodeSQLiteConnector extends SQLiteConnector
{
    public function connect(array $config): PDO
    {
        $pdo = parent::connect($config);
        // SQLite's built-in LOWER only folds ASCII. Indexed nicknames must also match Cyrillic.
        $pdo->sqliteCreateFunction(
            'lower',
            static fn (?string $value): ?string => $value === null ? null : mb_strtolower($value, 'UTF-8'),
            1,
            PDO::SQLITE_DETERMINISTIC,
        );

        return $pdo;
    }
}
