"use client";

import { use, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { useRequireAuth } from "@/lib/use-require-auth";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { signAndSubmit } from "@/lib/onchain";
import type { EventRecord, TicketType } from "@/lib/types";
import { FormError } from "@/components/form-error";
import { WalletConnectButton } from "@/components/wallet-connect-button";
import { Button } from "@/components/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { EventDetails } from "@/components/event-details";
import { buildPublishSummary } from "@/lib/event-details";
import { FieldHint, FormField, Input, Select } from "@/components/form-field";

export default function EventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { user, loading } = useAuth();

  const [event, setEvent] = useState<EventRecord | null>(null);
  const [loadingEvent, setLoadingEvent] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [ttName, setTtName] = useState("");
  const [ttPrice, setTtPrice] = useState("");
  const [ttQuantity, setTtQuantity] = useState("");
  const [savingTicketType, setSavingTicketType] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [showPublishReview, setShowPublishReview] = useState(false);

  const [issueEmail, setIssueEmail] = useState("");
  const [issueTicketTypeId, setIssueTicketTypeId] = useState("");
  const [issueSeat, setIssueSeat] = useState("");
  const [issuing, setIssuing] = useState(false);

  useRequireAuth();

  async function loadEvent() {
    const res = await apiFetch<EventRecord>(`/events/${id}`);
    setEvent(res);
    if (res.ticketTypes && res.ticketTypes.length > 0 && !issueTicketTypeId) {
      setIssueTicketTypeId(res.ticketTypes[0].id);
    }
  }

  useEffect(() => {
    if (!user) return;
    async function run() {
      await loadEvent();
      setLoadingEvent(false);
    }
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user]);

  async function handleAddTicketType(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavingTicketType(true);
    try {
      const tt = await apiFetch<TicketType>(`/events/${id}/ticket-types`, {
        method: "POST",
        body: {
          name: ttName,
          price: ttPrice,
          quantityTotal: Number(ttQuantity),
        },
      });
      setEvent((prev) =>
        prev
          ? { ...prev, ticketTypes: [...(prev.ticketTypes ?? []), tt] }
          : prev,
      );
      setTtName("");
      setTtPrice("");
      setTtQuantity("");
    } catch (err) {
      setError(getErrorMessage(err, "Could not add the ticket type."));
    } finally {
      setSavingTicketType(false);
    }
  }

  async function handlePublish() {
    if (!user?.stellarPublicKey) {
      setError("Connect your organization’s Stellar wallet before publishing.");
      return;
    }
    setError(null);
    setNotice(null);
    setShowPublishReview(true);
  }

  async function confirmPublish() {
    if (!user?.stellarPublicKey || !event) {
      setError("Connect your organization’s Stellar wallet before publishing.");
      return;
    }
    if (!event.ticketTypes || event.ticketTypes.length === 0) {
      setError("Add at least one ticket type before publishing.");
      return;
    }
    setShowPublishReview(false);
    setPublishing(true);
    try {
      const { unsignedXdr } = await apiFetch<{ unsignedXdr: string }>(
        `/events/${id}/publish`,
        {
          method: "POST",
        },
      );
      await signAndSubmit(unsignedXdr, user.stellarPublicKey, (signedXdr) =>
        apiFetch(`/events/${id}/confirm-publish`, {
          method: "POST",
          body: { signedXdr },
        }),
      );
      setNotice("Event published on-chain.");
    } catch (err) {
      setError(getErrorMessage(err, "Could not publish this event."));
    } finally {
      setPublishing(false);
    }
    // Reload separately so a network hiccup here never overwrites the success notice.
    try {
      await loadEvent();
    } catch {
      // non-fatal — the publish succeeded; stale data will refresh on next load
    }
  }

  async function handleIssue(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.stellarPublicKey) {
      setError(
        "Connect your organization’s Stellar wallet before issuing tickets.",
      );
      return;
    }
    setError(null);
    setNotice(null);
    setIssuing(true);
    try {
      const recipient = await apiFetch<{ id: string }>(
        `/users/lookup?email=${encodeURIComponent(issueEmail)}`,
      );
      const { unsignedXdr } = await apiFetch<{ unsignedXdr: string }>(
        "/tickets/issue",
        {
          method: "POST",
          body: {
            ticketTypeId: issueTicketTypeId,
            toUserId: recipient.id,
            seat: issueSeat || undefined,
          },
        },
      );
      await signAndSubmit(unsignedXdr, user.stellarPublicKey, (signedXdr) =>
        apiFetch("/tickets/confirm-issue", {
          method: "POST",
          body: {
            ticketTypeId: issueTicketTypeId,
            toUserId: recipient.id,
            seat: issueSeat || undefined,
            signedXdr,
          },
        }),
      );
      setNotice(`Ticket issued to ${issueEmail}.`);
      setIssueEmail("");
      setIssueSeat("");
    } catch (err) {
      setError(getErrorMessage(err, "Could not issue this ticket."));
    } finally {
      setIssuing(false);
    }
    // Reload separately so a network hiccup here never overwrites the success notice.
    try {
      await loadEvent();
    } catch {
      // non-fatal — the ticket was issued; stale data will refresh on next load
    }
  }

  if (loading || !user || loadingEvent || !event) return null;
  const hasTicketTypes = Boolean(event.ticketTypes?.length);

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <Breadcrumbs
        className="mb-6"
        items={[
          { label: "Dashboard", href: "/dashboard" },
          {
            label: event.organization?.name ?? "Organization",
            href: `/dashboard/organizations/${event.organizationId}`,
          },
          { label: event.name },
        ]}
      />
      <p className="text-sm text-muted">{event.venue}</p>
      <div className="mt-1 flex items-center gap-3">
        <h1 className="font-heading text-3xl font-bold">{event.name}</h1>
        <StatusBadge status={event.status} />
      </div>

      <EventDetails event={event} />

      <div className="mt-4">
        <WalletConnectButton />
      </div>

      {error && (
        <div className="mt-6">
          <FormError message={error} />
        </div>
      )}
      {notice && (
        <p className="mt-6 text-sm text-gradient font-medium">{notice}</p>
      )}

      {event.status === "DRAFT" && (
        <>
          <Button
            onClick={handlePublish}
            loading={publishing}
            disabled={!hasTicketTypes}
            className="mt-6"
          >
            {publishing
              ? "Publishing…"
              : hasTicketTypes
                ? "Publish event on-chain"
                : "Add ticket types first"}
          </Button>
          {!hasTicketTypes && (
            <p className="mt-2 text-sm text-muted">
              Add at least one ticket type before publishing.
            </p>
          )}
          {/* #278: publishing is irreversible, so it needs an explicit confirm. */}
          <ConfirmDialog
            open={showPublishReview}
            title="Publish this event on-chain?"
            confirmLabel="Confirm and publish"
            loadingLabel="Publishing…"
            loading={publishing}
            onConfirm={confirmPublish}
            onCancel={() => setShowPublishReview(false)}
          >
            <p>
              Publishing writes this event to the ticketing contract and opens
              ticket sales.{" "}
              <strong className="text-foreground">
                The resale cap and organizer royalty below can&apos;t be changed
                after publishing.
              </strong>{" "}
              Review the details before your wallet asks you to sign.
            </p>
            <pre className="mt-4 whitespace-pre-wrap rounded-md border border-border bg-background p-3 text-sm text-foreground">
              {buildPublishSummary(event)}
            </pre>
          </ConfirmDialog>
        </>
      )}

      <h2 className="mt-10 font-heading text-xl font-bold">Ticket types</h2>
      {!event.ticketTypes || event.ticketTypes.length === 0 ? (
        <p className="mt-4 text-muted">No ticket types yet.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {event.ticketTypes.map((tt) => (
            <li
              key={tt.id}
              className="flex items-center justify-between rounded-lg border border-border p-4"
            >
              <span>{tt.name}</span>
              <span className="text-sm text-muted">
                {tt.price} · {tt.quantityIssued}/{tt.quantityTotal} issued
              </span>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={handleAddTicketType}
        className="mt-4 flex flex-wrap items-end gap-3"
      >
        <FormField label="Name">
          <Input
            required
            placeholder="GA"
            value={ttName}
            onChange={(e) => setTtName(e.target.value)}
            className="w-28"
          />
        </FormField>
        <FormField label="Price">
          <Input
            required
            inputMode="numeric"
            placeholder="1000"
            value={ttPrice}
            onChange={(e) => setTtPrice(e.target.value)}
            className="w-28"
          />
        </FormField>
        <FormField label="Quantity">
          <Input
            required
            inputMode="numeric"
            placeholder="100"
            value={ttQuantity}
            onChange={(e) => setTtQuantity(e.target.value)}
            className="w-28"
          />
        </FormField>
        <Button type="submit" loading={savingTicketType} variant="secondary">
          {savingTicketType ? "Adding…" : "Add ticket type"}
        </Button>
      </form>

      {event.ticketTypes && event.ticketTypes.length > 0 && (
        <>
          <h2 className="mt-10 font-heading text-xl font-bold">
            Issue a ticket
          </h2>
          <form onSubmit={handleIssue} className="mt-4 flex flex-col gap-4">
            <FormField label="Recipient email">
              <Input
                type="email"
                required
                value={issueEmail}
                onChange={(e) => setIssueEmail(e.target.value)}
              />
              <FieldHint>
                The recipient must already have a StellarTickets account with a
                connected wallet.
              </FieldHint>
            </FormField>
            <FormField label="Ticket type">
              <Select
                value={issueTicketTypeId}
                onChange={(e) => setIssueTicketTypeId(e.target.value)}
              >
                {event.ticketTypes.map((tt) => (
                  <option key={tt.id} value={tt.id}>
                    {tt.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Seat (optional)">
              <Input
                value={issueSeat}
                onChange={(e) => setIssueSeat(e.target.value)}
              />
            </FormField>
            <Button type="submit" loading={issuing} className="self-start">
              {issuing ? "Issuing…" : "Issue ticket"}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
