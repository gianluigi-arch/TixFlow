import 'dotenv/config';
import { parseEnvironment } from './envSchema';

export const env = parseEnvironment(process.env);
