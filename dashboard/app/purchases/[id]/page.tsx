'use client';

import { ShoppingCart } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { use, useCallback } from 'react';
import { EmptyState, PageWindow } from '@/components/app/blocks';
import { RunView } from '@/components/demo/RunView';
import { useHeaderBack } from '@/components/demo/Shell';
import { api, runner } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';

export default function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const data = usePoll(() => api.run(id), 3000, [id]);
  const state = usePoll(() => runner.run(id), 3000, [id]);
  const back = useCallback(() => router.push('/purchases'), [router]);
  useHeaderBack(back);

  if (data.error && !data.data) {
    return <PageWindow icon={<ShoppingCart />} title="Purchase"><EmptyState kind="error" title="This run didn’t load" onRetry={() => void data.reload()} /></PageWindow>;
  }
  return <RunView data={data.data} runner={state.data} />;
}
