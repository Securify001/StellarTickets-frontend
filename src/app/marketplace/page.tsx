'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useRequireAuth } from '@/lib/use-require-auth';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { signAndSubmit } from '@/lib/onchain';
import type { ResaleListing } from '@/lib/types';
import { FormError } from '@/components/form-error';
import { WalletConnectButton } from '@/components/wallet-connect-button';
import { Button } from '@/components/button';
import { publicSellerName } from '@/lib/display-name';
import { formatEventDate } from '@/lib/event-details';
import { ConfirmDialog } from '@/components/confirm-dialog';

export default function MarketplacePage() {
  const { user, loading } = useAuth();
  const [listings, setListings] = useState<ResaleListing[]>([]);
  const [loadingListings, setLoadingListings] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [buyingTicketId, setBuyingTicketId] = useState<string | null>(null);
  const [pendingListing, setPendingListing] = useState<ResaleListing | null>(null);
  const [selectedListing, setSelectedListing] = useState<ResaleListing | null>(null);

  useRequireAuth();

  useEffect(() => {
    if (!user) return;
    apiFetch<ResaleListing[]>('/tickets/resale')
      .then(setListings)
      .catch((err) => setError(getErrorMessage(err, 'Could not load resale listings.')))
      .finally(() => setLoadingListings(false));
  }, [user]);

  function handleBuy(listing: ResaleListing) {
    setError(null);
    setNotice(null);
    setPendingListing(listing);
  }

  async function confirmBuy() {
    if (!pendingListing) return;
    if (!user?.stellarPublicKey) {
      setError('Connect your wallet before buying a resale ticket.');
      setPendingListing(null);
      setSelectedListing(null);
      return;
    }

    const listing = pendingListing;
    setError(null);
    setBuyingTicketId(listing.ticketId);
    try {
      const { unsignedXdr } = await apiFetch<{ unsignedXdr: string }>(
        `/tickets/${listing.ticketId}/buy-resale`,
        { method: 'POST' },
      );
      await signAndSubmit(unsignedXdr, user.stellarPublicKey, (signedXdr) =>
        apiFetch(`/tickets/${listing.ticketId}/confirm-buy-resale`, {
          method: 'POST',
          body: { signedXdr },
        }),
      );
      setNotice('Ticket purchased — find it under My tickets.');
      setListings((prev) => prev.filter((l) => l.ticketId !== listing.ticketId));
      setListings((prev) => prev.filter((l) => l.ticketId !== ticketId));
      setSelectedListing(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not complete the purchase.'));
      setSelectedListing(null);
    } finally {
      setBuyingTicketId(null);
      setPendingListing(null);
    }
  }

  if (loading || !user) return null;

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="font-heading text-3xl font-bold">Resale marketplace</h1>
      <p className="mt-2 text-muted">
        Every listing below is a real ticket resold under its event’s anti-scalping price cap and
        organizer royalty, settled on-chain.
      </p>
      <div className="mt-4">
        <WalletConnectButton />
      </div>

      {error && (
        <div className="mt-6">
          <FormError message={error} />
        </div>
      )}
      {notice && <p className="mt-6 text-sm text-gradient font-medium">{notice}</p>}

      {loadingListings ? (
        <p className="mt-8 text-muted">Loading…</p>
      ) : listings.length === 0 ? (
        error ? null : (
          <p className="mt-8 text-muted">No tickets are listed for resale right now.</p>
        )
      ) : (
        <ul className="mt-8 flex flex-col gap-3">
          {listings.map((listing) => {
            const isOwnListing = listing.sellerId === user.id;
            return (
              <li
                key={listing.id}
                className="flex flex-col gap-3 rounded-lg border border-border p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="break-words font-medium">{listing.ticket.event.name}</p>
                    {isOwnListing && (
                      <span className="rounded border border-border bg-surface-2 px-2 py-0.5 text-xs font-medium text-success">
                        Your listing
                      </span>
                    )}
                  </div>
                  <p className="break-words text-sm text-muted">
                    {listing.ticket.ticketType.name} · {listing.ticket.event.venue} · sold by{' '}
                    {publicSellerName(listing.seller?.name)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  <span className="font-mono">{listing.price}</span>
                  <Button
                    onClick={() => handleBuy(listing)}
                    onClick={() => setSelectedListing(listing)}
                    loading={buyingTicketId === listing.ticketId}
                    disabled={isOwnListing}
                    className="text-sm"
                  >
                    {buyingTicketId === listing.ticketId ? 'Buying…' : 'Buy'}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pendingListing && (
        <ConfirmDialog
          open
          title="Confirm ticket purchase?"
          confirmLabel="Confirm purchase"
          loadingLabel="Purchasing…"
          loading={buyingTicketId === pendingListing.ticketId}
          onConfirm={confirmBuy}
          onCancel={() => {
            if (!buyingTicketId) setPendingListing(null);
          }}
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-foreground">
            <dt className="text-muted">Event</dt>
            <dd>{pendingListing.ticket.event.name}</dd>
            <dt className="text-muted">Date</dt>
            <dd>{formatEventDate(pendingListing.ticket.event.startsAt)}</dd>
            <dt className="text-muted">Ticket type</dt>
            <dd>{pendingListing.ticket.ticketType.name}</dd>
            <dt className="text-muted">Price</dt>
            <dd>{pendingListing.price} XLM</dd>
            <dt className="text-muted">Seller</dt>
            <dd>{publicSellerName(pendingListing.seller?.name)}</dd>
          </dl>
          <p className="mt-3">
            This transaction is <strong className="text-foreground">irreversible</strong>. Please
            verify the purchase details before continuing.
          </p>
        </ConfirmDialog>
      )}
      <ConfirmDialog
        open={selectedListing !== null}
        title="Confirm resale purchase?"
        confirmLabel="Confirm purchase"
        loadingLabel="Buying…"
        loading={buyingTicketId !== null}
        onConfirm={() => {
          if (selectedListing) void handleBuy(selectedListing.ticketId);
        }}
        onCancel={() => {
          if (buyingTicketId === null) setSelectedListing(null);
        }}
      >
        {selectedListing && (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-foreground">
              <dt className="text-muted">Event</dt>
              <dd>{selectedListing.ticket.event.name}</dd>
              <dt className="text-muted">Date</dt>
              <dd>{formatEventDate(selectedListing.ticket.event.startsAt)}</dd>
              <dt className="text-muted">Ticket type</dt>
              <dd>{selectedListing.ticket.ticketType.name}</dd>
              <dt className="text-muted">Price</dt>
              <dd>{selectedListing.price} XLM</dd>
              <dt className="text-muted">Seller</dt>
              <dd>{publicSellerName(selectedListing.seller?.name)}</dd>
            </dl>
            <p className="mt-3 text-danger">
              This transaction is irreversible. Review the purchase details before continuing.
            </p>
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}
