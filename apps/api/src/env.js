import { config } from 'dotenv';
// Workspace commands run from apps/api. Load the repository .env when present.
config({path:new URL('../../../.env',import.meta.url),quiet:true});
