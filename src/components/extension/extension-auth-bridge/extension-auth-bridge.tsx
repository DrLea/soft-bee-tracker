'use client';

import { useEffect, useState } from 'react';

import { publishSessionToExtension, type ExtensionPublishResult } from '@/lib/extension/publish-session';

import content from './content.json';

export function ExtensionAuthBridge() {
  const [status, setStatus] = useState<BridgeStatus>('pending');

  useEffect(() => {
    let isCurrent = true;

    function applyPublishResult(result: ExtensionPublishResult) {
      if (isCurrent) {
        setStatus(toBridgeStatus(result));
      }
    }

    function applyPublishFailure() {
      if (isCurrent) {
        setStatus('extension-missing');
      }
    }

    void publishSessionToExtension().then(applyPublishResult).catch(applyPublishFailure);

    const timeout = window.setTimeout(() => {
      if (!isCurrent) {
        return;
      }

      setStatus((current) => (current === 'pending' ? 'extension-missing' : current));
    }, 8000);

    return () => {
      isCurrent = false;
      window.clearTimeout(timeout);
    };
  }, []);

  const copy = BRIDGE_COPY[status];

  return (
    <section className='flex max-w-lg flex-col gap-2' aria-live='polite'>
      <h1 className='text-2xl font-semibold tracking-tight'>{copy.title}</h1>
      <p className='text-muted-foreground text-sm'>{copy.body}</p>
    </section>
  );
}

function toBridgeStatus(result: ExtensionPublishResult): BridgeStatus {
  if (result === 'unavailable') {
    return 'extension-missing';
  }

  return result;
}

const BRIDGE_COPY: Record<BridgeStatus, BridgeCopy> = {
  pending: { title: content.pendingTitle, body: content.pendingBody },
  connected: { title: content.connectedTitle, body: content.connectedBody },
  missing: { title: content.missingTitle, body: content.missingBody },
  rejected: { title: content.rejectedTitle, body: content.rejectedBody },
  'extension-missing': { title: content.extensionMissingTitle, body: content.extensionMissingBody }
};

interface BridgeCopy {
  title: string;
  body: string;
}

type BridgeStatus = 'pending' | 'connected' | 'missing' | 'rejected' | 'extension-missing';
