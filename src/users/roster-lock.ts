import { EntityManager } from 'typeorm';

/** Evita que la planilla y el panel escriban a la vez sobre los integrantes. */
export const lockRoster = (tx: EntityManager) =>
  tx.query(`SELECT pg_advisory_xact_lock(748201)`);
