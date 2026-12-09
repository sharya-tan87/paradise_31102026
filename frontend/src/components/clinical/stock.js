import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck } from 'lucide-react';

// Must match backend/controllers/inventoryController.js
export const MAX_MOVEMENT_QUANTITY = 100000;
export const MAX_BALANCE = 2147483647;
export const NOTE_MAX_LENGTH = 255;

/** Icon per stock movement type: stock in, stock out, count adjustment. */
export const MOVEMENT_ICONS = { in: ArrowDownToLine, out: ArrowUpFromLine, adjust: ClipboardCheck };
