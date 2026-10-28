import { notFound } from 'next/navigation';
import { AppError } from './errors';

/** For server components: awaits a service call and turns "not found" into Next's 404 page. Other errors propagate. */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
}
