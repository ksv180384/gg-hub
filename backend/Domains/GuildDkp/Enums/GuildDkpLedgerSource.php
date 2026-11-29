<?php

namespace Domains\GuildDkp\Enums;

enum GuildDkpLedgerSource: string
{
    case Event = 'event';
    case Manual = 'manual';
    case BankGrant = 'bank_grant';
    case BankGrantRevoke = 'bank_grant_revoke';
    case ShadowTransfer = 'shadow_transfer';
    case HistoricalEvent = 'historical_event';
    case HistoricalEventCorrection = 'historical_event_correction';
    case Auction = 'auction';
}
