'use client';

import { use, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { StateBlock } from '@/components/system';
import { faChevronLeft } from '@/components/system/icons';
import { api, runner } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { PageWindow, RunView } from '@/components/demo/RunView';
import { useHeaderBack } from '@/components/demo/Shell';

export default function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const data = usePoll(() => api.run(id), 3000, [id]);
  const state = usePoll(() => runner.run(id), 3000, [id]);
  const back = useCallback(() => router.push('/purchases'), [router]);
  useHeaderBack(back);

  if (data.error && !data.data) {
    return <PageWindow icon={<FontAwesomeIcon icon={faChevronLeft} />} title="Purchase"><StateBlock kind="error" frame="surface" title="This run didn’t load" onRetry={() => void data.reload()} /></PageWindow>;
  }
  return <RunView data={data.data} runner={state.data} />;
}
