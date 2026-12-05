import { onBeforeUnmount, ref, shallowRef } from 'vue';
import { ApplicationError } from '../../application/errors/application-error.ts';
import { errorMessage } from './error-message.ts';
import type { Page } from '../../application/models/pagination.ts';
import { PageController } from '../../application/controllers/page-controller.ts';

// Holds one bounded page, not a growing cache. Generation fences late responses.
export function usePage<T>(load: (cursor: string | null) => Promise<Page<T>>, expired: () => void, unavailable: () => void = () => {}) {
  const data = shallowRef<Page<T> | null>(null);
  const loading = ref(false); const error = ref(''); const cursor = ref<string | null>(null);
  const controller = new PageController<T>();
  function clear() { controller.invalidate(); data.value = null; error.value = ''; loading.value = false; cursor.value = null; }
  async function fetchPage(after: string | null = null) {
    data.value = null; error.value = ''; loading.value = true; cursor.value = after;
    const result = await controller.load(load, after);
    if (result.kind === 'stale') return;
    if (result.kind === 'loaded') data.value = result.page;
    else {
      const failure = result.error;
      if (failure instanceof ApplicationError && failure.kind === 'unauthorized') expired();
      else if (failure instanceof ApplicationError && failure.kind === 'not-found') {
        error.value = 'El grupo no existe o ya no tienes acceso.'; unavailable();
      } else error.value = errorMessage(failure);
    }
    loading.value = false;
  }
  onBeforeUnmount(clear);
  return { data, loading, error, cursor, fetchPage, clear };
}
