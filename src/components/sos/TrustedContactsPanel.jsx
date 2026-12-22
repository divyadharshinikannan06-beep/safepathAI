import {
  AlertCircle,
  Check,
  Edit2,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  PhoneCall,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useState } from 'react'
import {
  createTrustedContact,
  deleteTrustedContact,
  updateTrustedContact,
} from '../../services/sosService'
import { cn } from '../../utils/cn'
import {
  RELATIONSHIP_SUGGESTIONS,
  buildSmsHref,
  buildTelHref,
  validateTrustedContactForm,
} from '../../utils/sosDisplay'

const EMPTY_FORM = {
  name: '',
  relationship: 'Family',
  phone: '',
  email: '',
}

export function TrustedContactsPanel({
  contacts = [],
  maxContacts = 5,
  emergencyDraft = '',
  onContactsChanged,
  onRequestCallConfirm,
}) {
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [panelError, setPanelError] = useState('')

  const openAddForm = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormError('')
    setFormOpen(true)
  }

  const openEditForm = (contact) => {
    setEditingId(contact.id)
    setForm({
      name: contact.name || '',
      relationship: contact.relationship || 'Family',
      phone: contact.phone || '',
      email: contact.email || '',
    })
    setFormError('')
    setFormOpen(true)
  }

  const closeForm = () => {
    setFormOpen(false)
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormError('')
  }

  const handleSave = async (event) => {
    event.preventDefault()
    setFormError('')
    const validationError = validateTrustedContactForm(form)
    if (validationError) {
      setFormError(validationError)
      return
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateTrustedContact(editingId, form)
      } else {
        await createTrustedContact(form)
      }
      closeForm()
      await onContactsChanged?.()
    } catch (error) {
      setFormError(
        error?.message || 'Unable to save trusted contact right now.',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (contactId) => {
    setPanelError('')
    setDeletingId(contactId)
    try {
      await deleteTrustedContact(contactId)
      setConfirmDeleteId(null)
      await onContactsChanged?.()
    } catch (error) {
      setPanelError(
        error?.message || 'Unable to remove trusted contact right now.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  const atLimit = contacts.length >= maxContacts

  return (
    <section
      aria-labelledby="trusted-contacts-heading"
      className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-4 sm:p-5 shadow-[0_8px_24px_-16px_rgba(38,59,53,0.16)] space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Users className="h-4.5 w-4.5 text-forest" aria-hidden="true" />
            <h2
              id="trusted-contacts-heading"
              className="text-base font-bold text-forest"
            >
              Trusted Emergency Contacts ({contacts.length}/{maxContacts})
            </h2>
          </div>
          <p className="text-xs text-forest-muted flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Private to your SafePath account. Contacts receive email alerts
              only when you confirm SOS.
            </span>
          </p>
        </div>

        {!formOpen && (
          <button
            type="button"
            disabled={atLimit}
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-forest px-3.5 py-2 text-xs font-semibold text-ivory hover:bg-forest/90 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{atLimit ? 'Limit reached' : 'Add contact'}</span>
          </button>
        )}
      </div>

      {panelError && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] bg-peach/70 border border-danger-soft/35 px-3 py-2 text-xs text-danger-soft flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{panelError}</span>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSave}
          className="rounded-[var(--radius-lg)] border border-sage bg-ivory/80 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-[0.05em] text-forest">
              {editingId ? 'Edit Trusted Contact' : 'New Trusted Contact'}
            </h3>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Close contact form"
              className="rounded p-1 text-forest-muted hover:text-forest hover:bg-sage/40 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="contact-name"
                className="block text-xs font-semibold text-forest"
              >
                Full name
              </label>
              <input
                id="contact-name"
                type="text"
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Meera Krishnan"
                className="w-full rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-2 text-xs sm:text-sm text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="contact-relationship"
                className="block text-xs font-semibold text-forest"
              >
                Relationship
              </label>
              <input
                id="contact-relationship"
                type="text"
                required
                maxLength={40}
                list="relationship-presets"
                value={form.relationship}
                onChange={(e) =>
                  setForm({ ...form, relationship: e.target.value })
                }
                placeholder="Family, Friend, Partner..."
                className="w-full rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-2 text-xs sm:text-sm text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45"
              />
              <datalist id="relationship-presets">
                {RELATIONSHIP_SUGGESTIONS.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="contact-phone"
                className="block text-xs font-semibold text-forest"
              >
                Phone number
              </label>
              <input
                id="contact-phone"
                type="tel"
                required
                maxLength={24}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 9876543210"
                className="w-full rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-2 text-xs sm:text-sm text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="contact-email"
                className="block text-xs font-semibold text-forest"
              >
                Email (optional, for Resend alerts)
              </label>
              <input
                id="contact-email"
                type="email"
                maxLength={254}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="contact@example.com"
                className="w-full rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-2 text-xs sm:text-sm text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45"
              />
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="text-xs font-medium text-danger-soft flex items-center gap-1.5"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeForm}
              className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-forest hover:bg-sage/35 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-forest px-4 py-1.5 text-xs font-semibold text-ivory hover:bg-forest/90 disabled:opacity-50 cursor-pointer"
            >
              {saving && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              <span>{editingId ? 'Save changes' : 'Save contact'}</span>
            </button>
          </div>
        </form>
      )}

      {contacts.length === 0 ? (
        <div className="rounded-[var(--radius-md)] border border-dashed border-border-subtle bg-ivory/70 p-5 text-center space-y-2">
          <p className="text-xs sm:text-sm font-semibold text-forest">
            No trusted contacts saved yet
          </p>
          <p className="text-xs text-forest-muted max-w-md mx-auto leading-relaxed">
            Add family or trusted friends here so you can confirm emergency
            emails and one-tap call or SMS drafts quickly. Direct 112 calling
            remains available even with zero contacts saved.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {contacts.map((contact) => {
            const isDeleting = confirmDeleteId === contact.id
            const smsHref = buildSmsHref(contact.phone, emergencyDraft)
            return (
              <li
                key={contact.id}
                className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/65 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-forest">
                      {contact.name}
                    </span>
                    <span className="rounded-full bg-sage/65 border border-[#B6D0BE] px-2 py-0.5 text-[10px] font-semibold text-forest">
                      {contact.relationship}
                    </span>
                  </div>
                  <p className="text-xs text-forest-muted flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span className="font-medium text-forest">
                      {contact.phone}
                    </span>
                    {contact.email ? (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3" aria-hidden="true" />
                        {contact.email}
                      </span>
                    ) : (
                      <span>No email (manual SMS / call only)</span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onRequestCallConfirm?.({
                        label: `Call ${contact.name} (${contact.phone})`,
                        href: buildTelHref(contact.phone),
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-forest hover:bg-sage/40 cursor-pointer"
                  >
                    <PhoneCall className="h-3 w-3" aria-hidden="true" />
                    <span>Call</span>
                  </button>

                  {smsHref && (
                    <a
                      href={smsHref}
                      className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-forest hover:bg-sage/40"
                    >
                      <MessageSquare className="h-3 w-3" aria-hidden="true" />
                      <span>SMS</span>
                    </a>
                  )}

                  <button
                    type="button"
                    aria-label={`Edit ${contact.name}`}
                    onClick={() => openEditForm(contact)}
                    className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2 py-1.5 text-[11px] font-medium text-forest-muted hover:text-forest cursor-pointer"
                  >
                    <Edit2 className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  {isDeleting ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={deletingId === contact.id}
                        onClick={() => void handleDelete(contact.id)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-danger-soft px-2.5 py-1.5 text-[11px] font-semibold text-surface cursor-pointer disabled:opacity-50',
                        )}
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2 py-1.5 text-[11px] text-forest cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Remove ${contact.name}`}
                      onClick={() => setConfirmDeleteId(contact.id)}
                      className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2 py-1.5 text-[11px] font-medium text-danger-soft hover:bg-peach/50 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
