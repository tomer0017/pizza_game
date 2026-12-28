import { config } from 'zod';

// The page forbids code that is put together while it runs. Without this, zod tries it once and Firefox complains.
config({ jitless: true });
