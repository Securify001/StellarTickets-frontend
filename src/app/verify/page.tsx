'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useRequireAuth } from '@/lib/use-require-auth';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { signAndSubmit } from '@/lib/onchain';
import { currentWalletAddress } from '@/lib/wallet';
import { FormError } from '@/components/form-error';
import { WalletConnectButton } from '@/components/wallet-connect-button';
import { Button } from '@/components/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { describeRevokeTarget } from '@/lib/revoke-confirm';
import { QrScanner } from '@/components/qr-scanner';
import { STATUS_LABELS, STATUS_STYLES } from '@/components/status-badge';

interface VerifyResult {
  ticketId: string;
  eventName: string;
  tier: string;
  seat: string;
  ownerName: string;
  status: 'VALID' | 'USED' | 'REVOKED' | 'RESALE';
  onChainOwner: string;
}

export default function VerifyPage() {
  const { user, loading } = useAuth();
  const [code, setCode] = useState('');
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false);

  useRequireAuth();

  async function lookup(ticketCode: string) {
    setError(null);
    setResult(null);
    setChecking(true);
    try {
      const res = await apiFetch<VerifyResult>(`/tickets/verify/${encodeURIComponent(ticketCode)}`);
      setResult(res);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not verify this ticket.'));
    } finally {
      setChecking(false);
    }
  }

  function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    void lookup(code);
  }

  function handleScanned(scanned: string) {
    setScanning(false);
    setCode(scanned);
    void lookup(scanned);
  }

  async function assertWalletMatches(): Promise<boolean> {
    const freighterAddress = await currentWalletAddress();
    if (freighterAddress !== user?.stellarPublicKey) {
      const expected = user?.stellarPublicKey ?? '(none)';
      const got = freighterAddress ?? '(no wallet connected)';
      setError(
        `Wallet mismatch: your account is signed in as ${expected} but Freighter has ${got} selected. ` +
          `Switch to the correct account in Freighter and try again.`,
      );
      return false;
    }
    return true;
  }

  async function handleCheckIn() {
    if (!result || !user?.stellarPublicKey) return;
    setError(null);
    setActionBusy(true);
    try {
      if (!(await assertWalletMatches())) return;
      const { unsignedXdr } = await apiFetch<{ unsignedXdr: string }>(
        `/tickets/${result.ticketId}/check-in`,
        { method: 'POST' },
      );
      await signAndSubmit(unsignedXdr, user.stellarPublicKey, (signedXdr) =>
        apiFetch(`/tickets/${result.ticketId}/confirm-check-in`, {
          method: 'POST',
          body: { signedXdr },
        }),
      );
      setResult({ ...result, status: 'USED' });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not check in this ticket.'));
    } finally {
      setActionBusy(false);
    }
  }

  // #246: revoking is permanent, so the button only opens a confirmation;
  // the on-chain revoke runs from the dialog's confirm button.
  async function handleRevoke() {
    setConfirmRevokeOpen(false);
    if (!result || !user?.stellarPublicKey) return;
    setError(null);
    setActionBusy(true);
    try {
      if (!(await assertWalletMatches())) return;
      const { unsignedXdr } = await apiFetch<{ unsignedXdr: string }>(
        `/tickets/${result.ticketId}/revoke`,
        { method: 'POST' },
      );
      await signAndSubmit(unsignedXdr, user.stellarPublicKey, (signedXdr) =>
        apiFetch(`/tickets/${result.ticketId}/confirm-revoke`, {
          method: 'POST',
          body: { signedXdr },
        }),
      );
      setResult({ ...result, status: 'REVOKED' });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not revoke this ticket.'));
    } finally {
      setActionBusy(false);
    }
  }

  if (loading || !user) return null;

  return (
    <div className="mx-auto max-w-lg px-6 py-16">
      <h1 className="font-heading text-3xl font-bold">Verify a ticket</h1>
      <p className="mt-2 text-muted">
        Enter the code from a ticket’s QR to check its on-chain owner and status before admitting
        entry. You must be staff on the event’s organization to verify or check in its tickets.
      </p>
      <div className="mt-4">
        <WalletConnectButton />
      </div>

      <form onSubmit={handleLookup} className="mt-6 flex gap-3">
        <label htmlFor="ticket-code" className="sr-only">Ticket code</label>
        <input
          id="ticket-code"
          required
          placeholder="Ticket code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="flex-1 rounded-md border border-border bg-surface px-3 py-2 font-mono text-sm"
        />
        <Button
          type="submit"
          loading={checking}
        >
          {checking ? 'Checking…' : 'Verify'}
        </Button>
      </form>

      <div className="mt-3">
        <Button
          type="button"
          variant="secondary"
          onClick={() => setScanning((on) => !on)}
        >
          {scanning ? 'Stop scanning' : 'Scan with camera'}
        </Button>
      </div>
      {scanning && (
        <div className="mt-3">
          <QrScanner onDetected={handleScanned} />
        </div>
      )}

      {error && (
        <div className="mt-6">
          <FormError message={error} />
        </div>
      )}

      {result && (
        <div className={`mt-6 rounded-lg border p-6 ${STATUS_STYLES[result.status]}`}>
          <p className="text-lg font-semibold">{STATUS_LABELS[result.status]}</p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm text-foreground">
            <dt className="text-muted">Event</dt>
            <dd>{result.eventName}</dd>
            <dt className="text-muted">Tier / seat</dt>
            <dd>
              {result.tier}{result.seat?.trim() ? ` · Seat ${result.seat}` : ' · General admission'}
            </dd>
            <dt className="text-muted">Owner</dt>
            <dd>{result.ownerName}</dd>
            <dt className="text-muted">On-chain owner</dt>
            <dd className="truncate font-mono text-xs">{result.onChainOwner}</dd>
          </dl>
          <div className="mt-4 flex gap-3">
            {result.status === 'VALID' && (
              <Button
                onClick={handleCheckIn}
                loading={actionBusy}
                className="text-sm"
              >
                {actionBusy ? 'Working…' : 'Check in'}
              </Button>
            )}
            {result.status !== 'REVOKED' && (
              <Button
                onClick={() => setConfirmRevokeOpen(true)}
                loading={actionBusy}
                variant="danger"
                className="text-sm"
              >
                {actionBusy ? 'Working…' : 'Revoke'}
              </Button>
            )}
          </div>
        </div>
      )}

      {result && (
        <ConfirmDialog
          open={confirmRevokeOpen}
          title="Revoke this ticket?"
          confirmLabel="Revoke ticket"
          loadingLabel="Revoking…"
          loading={actionBusy}
          onConfirm={handleRevoke}
          onCancel={() => setConfirmRevokeOpen(false)}
        >
          <p className="font-medium text-foreground">{describeRevokeTarget(result)}</p>
          <p className="mt-2">
            Revocation is recorded on-chain and{' '}
            <strong className="text-foreground">can&apos;t be undone</strong>: the ticket will
            no longer be valid for entry, check-in or resale. Your wallet will ask you to sign.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
