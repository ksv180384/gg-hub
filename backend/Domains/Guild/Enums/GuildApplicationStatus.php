<?php

namespace Domains\Guild\Enums;

enum GuildApplicationStatus: string
{
    case Pending = 'pending';
    case Invitation = 'invitation';
    case Approved = 'approved';
    case Rejected = 'rejected';
    case Revoked = 'revoked';
    case Withdrawn = 'withdrawn';

    /** @return list<string> */
    public static function activeValues(): array
    {
        return [self::Pending->value, self::Invitation->value];
    }
}
