import m001 from './001_init';

/** Append new migrations here (never edit a shipped one). Applied once each, in order. */
export const migrations: ReadonlyArray<{ version: number; name: string; sql: string }> = [{ version: 1, name: 'init', sql: m001 }];
