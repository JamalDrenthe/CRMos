import { useMemo, useState } from 'react';
import { Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { filterRecordsForUser } from '@/lib/companyAccess';
import { cleanPhoneNumber } from '@/lib/phoneNumber';
import { useAuthStore } from '@/stores/authStore';
import { useCRMStore } from '@/stores/crmStore';
import { useTranslation } from '@/stores/languageStore';

// This opens the user's own dialer for regular Dutch numbers only. It never
// calls the telephony API, changes call state, or creates call/recording data.
const regularDutchPhone = /^\+31(?:[1-7]\d{8}|8[58]\d{7})$/;

export function HeaderQuickDial() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const companyFilter = useAuthStore((s) => s.adminCompanyFilter);
  const searchContacts = useCRMStore((s) => s.searchContacts);
  const contacts = useCRMStore((s) => s.contacts);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const term = query.trim();

  const matches = useMemo(() => {
    if (!user || !open || term.length < 2 || contacts.length === 0) return [];
    return filterRecordsForUser(user, searchContacts(term), companyFilter)
      .map((contact) => ({
        contact,
        number: [contact.phone, contact.mobile].map(cleanPhoneNumber).find((candidate) => regularDutchPhone.test(candidate)),
      }))
      .filter(({ number }) => Boolean(number))
      .slice(0, 8);
  }, [contacts, user, companyFilter, open, searchContacts, term]);
  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={(next) => {
      setOpen(next);
      if (!next) setQuery('');
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" aria-label={t('Direct dial')} title={t('Direct dial')}
          className="h-10 w-10 shrink-0 rounded-full p-0 lg:w-auto lg:gap-1.5 lg:px-3">
          <Phone aria-hidden="true" className="h-4 w-4" />
          <span className="hidden lg:inline">{t('Direct dial')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader className="pr-6">
          <DialogTitle>{t('Direct dial')}</DialogTitle>
          <DialogDescription>
            {t('Choose a contact to open your device’s phone app. CRMos does not start or record this call.')}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="header-dial-search">{t('Find a contact to call')}</Label>
          <Input id="header-dial-search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search by name or company')} className="h-11 text-base" />
        </div>
        {term.length < 2 ? (
          <p className="text-sm text-muted-foreground">{t('Type at least two characters to find a contact.')}</p>
        ) : matches.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">{t('No matching contact with a regular Dutch phone number.')}</p>
        ) : (
          <ul className="space-y-2">
            {matches.map(({ contact, number }) => (
              <li key={contact.id}>
                <Button asChild variant="outline" className="min-h-11 h-auto w-full justify-start gap-3 px-3 py-2 text-left">
                  <a href={`tel:${number}`}>
                    <Phone aria-hidden="true" className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{[contact.first_name, contact.last_name].filter(Boolean).join(' ') || t('Contact')}</span>
                      {contact.company && <span className="block truncate text-xs text-muted-foreground">{contact.company}</span>}
                    </span>
                    <span className="shrink-0 text-xs">{t('Open phone app')}</span>
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
