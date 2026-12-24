import { useCallback, useEffect, useState } from 'react';
import { tagsApi } from '../../api/tags';
import type { TagsPage } from '../../api/tagsTypes';

// The person's tags: read once on mount and again on reload(). `page` is null until read, and when the read fails.
export function useTags(): { page: TagsPage | null; reload: () => void } {
  const [page, setPage] = useState<TagsPage | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    tagsApi
      .list()
      .then((result) => current && setPage(result))
      .catch(() => current && setPage(null));
    return () => {
      current = false;
    };
  }, [version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { page, reload };
}
