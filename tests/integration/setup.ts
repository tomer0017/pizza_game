import type { TestProject } from 'vitest/node';
import { startDatabase } from '../support/database.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const db = await startDatabase();
  project.provide('databaseUrl', db.url);
  return () => db.stop();
}
