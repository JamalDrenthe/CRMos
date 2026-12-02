import { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/stores/authStore';
import { useCRMStore } from '@/stores/crmStore';
import {
  getAccessRequestStatus,
  isFirebaseConfigured,
  submitAccessRequest,
} from '@/lib/firebase';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { LanguageToggle } from '@/components/common/LanguageToggle';
import { useTranslation } from '@/stores/languageStore';
import {
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ArrowLeft,
  Building2,
  Lock,
  CheckCircle2,
  Mail,
  Send,
  KeyRound,
} from 'lucide-react';
import { CRMosLogo } from '@/components/common/CRMosLogo';
import { validateBusinessEmail } from '@/lib/companyAccess';
import { toast } from 'sonner';

type RegisterMode = 'request' | 'activate';

export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialMode: RegisterMode = searchParams.get('mode') === 'activate' ? 'activate' : 'request';
  const initialEmail = searchParams.get('email') || '';
  const selectedPlan = searchParams.get('plan');

  const { registerWithEmailAction } = useAuthStore();
  const { t } = useTranslation();

  const [mode, setMode] = useState<RegisterMode>(initialMode);
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [motivation, setMotivation] = useState('');
  const [password, setPassword] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(true);

  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailWarning, setEmailWarning] = useState('');
  const [requestSubmitted, setRequestSubmitted] = useState(false);

  const hasFirebase = isFirebaseConfigured();

  const handleEmailChange = (val: string) => {
    setEmail(val);
    if (val.includes('@') && val.includes('.')) {
      const check = validateBusinessEmail(val);
      if (!check.isValid) {
        setEmailWarning(check.error || 'Voer een zakelijk e-mailadres in.');
      } else {
        setEmailWarning('');
      }
    } else {
      setEmailWarning('');
    }
  };

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Vul je volledige naam in.');
      return;
    }

    if (!companyName.trim()) {
      setError('Vul de naam van je bedrijf in.');
      return;
    }

    const emailCheck = validateBusinessEmail(email);
    if (!emailCheck.isValid) {
      setError(emailCheck.error || 'Gebruik een zakelijk e-mailadres.');
      return;
    }

    if (!agreedToTerms) {
      setError('Ga akkoord met de algemene voorwaarden om verder te gaan.');
      return;
    }

    setIsLoading(true);
    try {
      await submitAccessRequest({
        name: name.trim(),
        email: email.trim(),
        companyName: companyName.trim(),
        roleRequested: 'agent',
        motivation: motivation.trim(),
      });
      setRequestSubmitted(true);
      toast.success('Toegangsaanvraag verzonden! Jamal beoordeelt je aanvraag.');
    } catch (err: unknown) {
      const message = (err as Error)?.message || 'Kon de aanvraag niet verzenden. Probeer het opnieuw.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const emailCheck = validateBusinessEmail(email);
    if (!emailCheck.isValid) {
      setError(emailCheck.error || 'Gebruik een zakelijk e-mailadres.');
      return;
    }

    if (password.length < 6) {
      setError('Het wachtwoord moet minimaal 6 tekens lang zijn.');
      return;
    }

    setIsLoading(true);
    try {
      let resolvedName = name.trim();
      let resolvedCompany = companyName.trim();

      if (hasFirebase) {
        const req = await getAccessRequestStatus(email.trim());
        if (!req) {
          setError('Geen aanvraag gevonden voor dit e-mailadres. Vraag eerst toegang aan.');
          setIsLoading(false);
          return;
        }
        if (req.status === 'pending') {
          setError('Je aanvraag is nog in behandeling bij Jamal. Zodra je bent goedgekeurd kun je je account activeren.');
          setIsLoading(false);
          return;
        }
        if (req.status === 'rejected') {
          setError('Je toegangsaanvraag is helaas afgewezen.');
          setIsLoading(false);
          return;
        }
        resolvedName = resolvedName || req.name;
        resolvedCompany = resolvedCompany || req.company_name;
      }

      const { user: registeredUser } = await registerWithEmailAction(
        resolvedName || email.split('@')[0],
        email.trim(),
        password,
        resolvedCompany || 'CRMos Bedrijf',
        'agent'
      );

      const userVvcTag =
        registeredUser.vvc_tag ||
        `vvc-usr-${registeredUser.id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}`;

      if (!hasFirebase) {
        const nameParts = (resolvedName || email.split('@')[0]).trim().split(/\s+/);
        useCRMStore.getState().addContact({
          id: `contact_usr_${registeredUser.id}`,
          first_name: nameParts[0] || 'Gebruiker',
          last_name: nameParts.slice(1).join(' ') || '',
          email: email.trim(),
          company: resolvedCompany || 'CRMos Bedrijf',
          title: registeredUser.role,
          status: 'customer',
          source: 'CRMos Account Aanmelding',
          vvc_tag: userVvcTag,
          tags: [userVvcTag, 'Aanmelding', 'CRMos Profiel'],
          custom_fields: { user_id: registeredUser.id, vvc_tag: userVvcTag },
        });
      }

      toast.success(`Welkom bij CRMos! Je eigen geïsoleerde workspace is geactiveerd (${userVvcTag}).`);
      navigate('/dashboard');
    } catch (err: unknown) {
      const eObj = err as { code?: string; message?: string };
      if (eObj.code === 'auth/email-already-in-use') {
        setError('Dit e-mailadres is al geactiveerd. Log direct in via de inlogpagina.');
      } else if (eObj.code === 'auth/weak-password') {
        setError('Kies een sterker wachtwoord (minimaal 6 tekens).');
      } else {
        setError(eObj.message || 'Activeren van je account is mislukt.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] flex flex-col justify-between bg-background selection:bg-primary/20 selection:text-primary">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] max-w-[90vw] h-[360px] bg-primary/10 dark:bg-blue-600/10 blur-[150px] rounded-full pointer-events-none -z-10" />

      <header className="w-full flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-5 z-20">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-all py-1.5 px-3 rounded-full bg-background/80 dark:bg-white/5 hover:bg-muted/60 dark:hover:bg-white/10 border border-border/50 dark:border-white/10 backdrop-blur-md shadow-xs active:scale-[0.97]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t('Back to website')}</span>
          <span className="sm:hidden">{t('Terug')}</span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-2.5">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 py-4 sm:py-8 z-10 w-full max-w-[460px] mx-auto">
        <div className="mb-4 sm:mb-6 flex flex-col items-center justify-center text-center">
          <Link to="/" className="transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98]">
            <CRMosLogo size="md" showTagline={true} />
          </Link>
          {selectedPlan && (
            <Badge variant="outline" className="mt-3 rounded-full px-3 py-0.5 text-[11px] bg-primary/10 text-primary border-primary/20 capitalize font-medium">
              Gekozen plan: {selectedPlan}
            </Badge>
          )}
        </div>

        <Card className="w-full rounded-[1.75rem] sm:rounded-[2rem] border border-border/60 dark:border-white/10 bg-card/90 dark:bg-[#121215]/85 backdrop-blur-2xl shadow-xl dark:shadow-[0_20px_60px_-15px_rgba(0,0,0,0.8)] overflow-hidden">
          <CardHeader className="space-y-1.5 text-center pb-4 pt-6 px-5 sm:px-7">
            <CardTitle className="text-xl sm:text-2xl font-semibold tracking-tight">
              {mode === 'request' ? 'Toegang aanvragen voor CRMos' : 'Goedgekeurd account activeren'}
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm text-muted-foreground">
              {mode === 'request'
                ? 'CRMos werkt op uitnodiging. Vraag toegang aan met je zakelijke e-mailadres.'
                : 'Vul je goedgekeurde zakelijke e-mailadres in en kies een wachtwoord.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 px-5 sm:px-6 pb-6">
            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-muted/60 border border-border/50">
              <button
                type="button"
                onClick={() => {
                  setMode('request');
                  setError('');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-1.5 ${
                  mode === 'request'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                <span>Aanvragen</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('activate');
                  setError('');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-1.5 ${
                  mode === 'activate'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Activeren</span>
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-xs text-destructive border border-destructive/20">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {mode === 'request' ? (
              requestSubmitted ? (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-3">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-500">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold text-sm text-foreground">Aanvraag ontvangen!</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Je aanvraag voor <strong className="text-foreground">{email}</strong> ({companyName}) is verstuurd naar Jamal. Zodra je aanvraag is goedgekeurd, kun je via het tabblad <strong>Activeren</strong> je wachtwoord instellen.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setMode('activate');
                      setRequestSubmitted(false);
                    }}
                    className="rounded-full text-xs"
                  >
                    Status controleren / Activeren
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleRequestSubmit} className="space-y-3.5">
                  <div className="space-y-1">
                    <Label htmlFor="name" className="text-xs font-medium text-foreground">
                      {t('Full Name')} <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="name"
                      type="text"
                      placeholder="bijv. Jan Jansen"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      className="h-10 rounded-xl bg-background/60 border-border/70 text-xs sm:text-sm"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="companyName" className="text-xs font-medium text-foreground flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-primary" />
                      <span>Bedrijfsnaam <span className="text-destructive">*</span></span>
                    </Label>
                    <Input
                      id="companyName"
                      type="text"
                      placeholder="bijv. Jansen BV"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      required
                      className="h-10 rounded-xl bg-background/60 border-border/70 text-xs sm:text-sm"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="email" className="text-xs font-medium text-foreground flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-primary" />
                        <span>Zakelijk e-mailadres <span className="text-destructive">*</span></span>
                      </Label>
                      <span className="text-[10px] text-muted-foreground">Geen privé mail</span>
                    </div>
                    <Input
                      id="email"
                      type="email"
                      placeholder="naam@jouwbedrijf.nl"
                      value={email}
                      onChange={(e) => handleEmailChange(e.target.value)}
                      required
                      className={`h-10 rounded-xl bg-background/60 border-border/70 text-xs sm:text-sm ${
                        emailWarning ? 'border-destructive/60 focus-visible:ring-destructive' : ''
                      }`}
                    />
                    {emailWarning && (
                      <p className="text-[11px] text-destructive flex items-center gap-1.5 mt-1 font-medium bg-destructive/10 p-2 rounded-lg border border-destructive/20">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{emailWarning}</span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="motivation" className="text-xs font-medium text-foreground">
                      Waarvoor wil je CRMos gebruiken? (optioneel)
                    </Label>
                    <Textarea
                      id="motivation"
                      rows={2}
                      placeholder="Korte toelichting over je team of toepassing..."
                      value={motivation}
                      onChange={(e) => setMotivation(e.target.value)}
                      className="rounded-xl bg-background/60 border-border/70 text-xs sm:text-sm resize-none"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-start gap-2 text-[11px] text-blue-700 dark:text-blue-300">
                    <Lock className="h-4 w-4 shrink-0 mt-0.5 text-blue-500" />
                    <span>
                      Na goedkeuring ontvang je je eigen geïsoleerde bedrijfsomgeving. Je ziet uitsluitend je eigen data en nooit contacten van andere gebruikers.
                    </span>
                  </div>

                  <div className="flex items-start gap-2 pt-0.5">
                    <input
                      type="checkbox"
                      id="terms"
                      checked={agreedToTerms}
                      onChange={(e) => setAgreedToTerms(e.target.checked)}
                      className="h-3.5 w-3.5 mt-0.5 rounded border-muted accent-primary cursor-pointer"
                    />
                    <label htmlFor="terms" className="text-[11px] text-muted-foreground cursor-pointer">
                      Ik ga akkoord met de <span className="underline text-foreground">Algemene Voorwaarden</span> en het <span className="underline text-foreground">Privacybeleid</span>.
                    </label>
                  </div>

                  <Button
                    type="submit"
                    className="w-full h-11 rounded-full font-medium text-xs sm:text-sm mt-1 shadow-sm"
                    disabled={isLoading}
                  >
                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
                    {isLoading ? 'Aanvraag verzenden...' : 'Toegangsaanvraag indienen'}
                  </Button>
                </form>
              )
            ) : (
              <form onSubmit={handleActivateSubmit} className="space-y-3.5">
                <div className="space-y-1">
                  <Label htmlFor="activate-email" className="text-xs font-medium text-foreground">
                    Goedgekeurd zakelijk e-mailadres <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="activate-email"
                    type="email"
                    placeholder="naam@jouwbedrijf.nl"
                    value={email}
                    onChange={(e) => handleEmailChange(e.target.value)}
                    required
                    className="h-10 rounded-xl bg-background/60 border-border/70 text-xs sm:text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="activate-password" className="text-xs font-medium text-foreground">
                    Kies een wachtwoord <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <Input
                      id="activate-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Minimaal 6 tekens"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      className="h-10 rounded-xl bg-background/60 border-border/70 text-xs sm:text-sm pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full h-11 rounded-full font-medium text-xs sm:text-sm mt-1 shadow-sm"
                  disabled={isLoading}
                >
                  {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <KeyRound className="h-4 w-4 mr-2" />}
                  {isLoading ? 'Account activeren...' : 'Account activeren met e-mail'}
                </Button>
              </form>
            )}

            <div className="text-center pt-1">
              <p className="text-xs text-muted-foreground">
                {t('Already have an account?')}{' '}
                <Link to="/login" className="font-semibold text-primary hover:underline">
                  {t('Log in here')}
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      </main>

      <footer className="py-4 pb-6 sm:pb-8 text-center text-[11px] text-muted-foreground/75 z-10 px-4">
        CRMos &bull; Powered by Google Cloud &amp; Firestore
      </footer>
    </div>
  );
}
