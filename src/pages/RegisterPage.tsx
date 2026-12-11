import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  generateAccessRequestReference,
  isFirebaseConfigured,
  submitAccessRequest,
} from '@/lib/firebase';
import { validateBusinessEmail } from '@/lib/companyAccess';
import { useAuthStore } from '@/stores/authStore';
import { useCRMStore } from '@/stores/crmStore';
import { useLanguageStore, type Language } from '@/stores/languageStore';
import { useThemeStore } from '@/stores/themeStore';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Menu,
  Moon,
  Phone,
  Send,
  ShieldCheck,
  Sun,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

type RegisterMode = 'request' | 'activate';
type ModalType = 'terms' | 'privacy' | 'security' | 'login' | null;

const INDUSTRY_OPTIONS = [
  'Zakelijke dienstverlening & Consultancy',
  'IT, Software & SaaS',
  'Marketing, Media & Agencies',
  'Bouw, Installatie & Techniek',
  'Vastgoed & Makelaardij',
  'E-commerce & Groothandel',
  'Financiële dienstverlening & Accountancy',
  'Zorg, Welzijn & Onderwijs',
  'Productie, Logistiek & Transport',
  'Anders',
] as const;

const COMPANY_SIZE_OPTIONS = [
  '1 - 5 medewerkers',
  '6 - 25 medewerkers',
  '26 - 100 medewerkers',
  '101 - 250 medewerkers',
  '250+ medewerkers',
] as const;

const COUNTRY_OPTIONS = [
  'Nederland',
  'België',
  'Duitsland',
  'Verenigd Koninkrijk',
  'Frankrijk',
  'Anders (EU)',
  'Buiten EU',
] as const;

const SEAT_OPTIONS = [
  { value: '1 - 5 gebruikers', label: '1 - 5', tier: 'Starter' },
  { value: '6 - 20 gebruikers', label: '6 - 20', tier: 'Groei' },
  { value: '21 - 50 gebruikers', label: '21 - 50', tier: 'Scale-up' },
  { value: '50+ gebruikers', label: '50+', tier: 'Enterprise' },
] as const;

const DEPARTMENT_OPTIONS = [
  'Sales & New Business',
  'Accountmanagement',
  'Klantenservice & Support',
  'Marketing',
  'Operations & Projecten',
  'Directie & Finance',
] as const;

const MODULE_OPTIONS = [
  {
    value: 'Contact- & Relatiebeheer',
    descNl: '360° klantprofielen, tijdlijn & notities',
    descEn: '360° customer profiles, timeline & notes',
  },
  {
    value: 'Sales Pipeline & Deals',
    descNl: 'Kanban-borden, prognoses & opvolgtaken',
    descEn: 'Kanban boards, forecasting & follow-ups',
  },
  {
    value: 'Offertes & Contracten',
    descNl: 'Digitaal ondertekenen & pdf-sjablonen',
    descEn: 'Digital signatures & PDF templates',
  },
  {
    value: 'Workflow Automatisering',
    descNl: 'Automatische triggers, e-mails & toewijzing',
    descEn: 'Automated triggers, emails & routing',
  },
  {
    value: 'E-mail & Agenda Sync',
    descNl: 'Tweerichtingskoppeling met inbox & afspraken',
    descEn: 'Two-way sync with inbox & calendar',
  },
  {
    value: 'KPI Dashboards & Rapportages',
    descNl: 'Realtime omzet- en conversie-inzichten',
    descEn: 'Real-time revenue & conversion insights',
  },
] as const;

const CURRENT_CRM_OPTIONS = [
  'Nog geen / Excel & Spreadsheets',
  'HubSpot',
  'Pipedrive',
  'Salesforce',
  'Teamleader',
  'Exact Online CRM',
  'Microsoft Dynamics 365',
  'Zoho CRM',
  'Maatwerk / Anders',
] as const;

const TIMELINE_OPTIONS = [
  'Zo snel mogelijk (< 2 weken)',
  'Binnen 1 maand',
  'Binnen 1 - 3 maanden',
  'Kwartaal 2 / Later dit jaar',
  'Oriënterend / Verkennen',
] as const;

const DATA_REGION_OPTIONS = [
  {
    value: 'EU — Amsterdam (NL) [AVG/GDPR]',
    label: 'EU — Amsterdam, Nederland (Aanbevolen, 100% AVG/GDPR)',
  },
  {
    value: 'EU — Frankfurt (DE) [AVG/GDPR]',
    label: 'EU — Frankfurt, Duitsland (ISO 27001 / AVG)',
  },
  {
    value: 'EU — Dublin (IE) [AVG/GDPR]',
    label: 'EU — Dublin, Ierland',
  },
  {
    value: 'UK — Londen',
    label: 'UK — Londen',
  },
] as const;

const INTEGRATION_OPTIONS = [
  'Microsoft 365 / Outlook',
  'Google Workspace',
  'Exact Online',
  'Moneybird',
  'Slack / MS Teams',
  'VoIP Telefonie',
  'Zapier / Make',
  'REST API & Webhooks',
] as const;

const SECURITY_OPTIONS = [
  { value: 'Verplichte 2FA', label: 'Verplichte 2FA voor teamleden' },
  { value: 'SSO (Microsoft Entra / SAML)', label: 'Single Sign-On (Entra ID / SAML)' },
  { value: 'Verwerkersovereenkomst (DPA)', label: 'Verwerkersovereenkomst (DPA) nodig' },
  { value: 'IP-Whitelisting & Audit Logs', label: 'IP-whitelisting & uitgebreide audit logs' },
] as const;

const ONBOARDING_OPTIONS = [
  {
    value: 'Zelfstandig verkennen',
    titleNl: 'Zelfstandig starten',
    titleEn: 'Self-service start',
    descNl: 'Direct inloggen en je omgeving ontdekken',
    descEn: 'Log in right away and explore your workspace',
  },
  {
    value: '1-op-1 Demo & Onboarding',
    titleNl: '1-op-1 Demo',
    titleEn: '1-on-1 Demo',
    descNl: 'Persoonlijke rondleiding van 20 min',
    descEn: 'Personal 20-minute guided walkthrough',
  },
  {
    value: 'Maatwerk inrichting & offerte',
    titleNl: 'Maatwerk advies',
    titleEn: 'Tailored setup',
    descNl: 'Samen de architectuur & offerte bespreken',
    descEn: 'Discuss architecture & custom quote together',
  },
] as const;

const I18N = {
  nl: {
    badgeText: 'Geïsoleerde B2B Bedrijfsomgeving',
    pageTitle: 'Vraag toegang aan tot CRMos',
    pageSubtitle:
      'Vertel ons meer over je organisatie en wensen, zodat we direct een op maat ingerichte en volledig afgeschermde omgeving voor je team kunnen klaarzetten.',
    activateTitle: 'Goedgekeurd account activeren',
    activateSubtitle:
      'Is jouw zakelijke aanvraag goedgekeurd? Kies hier een wachtwoord en activeer direct jouw geïsoleerde CRMos-bedrijfsomgeving.',
    modeRequest: 'Toegang aanvragen',
    modeActivate: 'Account activeren',
    tab1: 'Organisatie',
    tab2: 'Team & Doel',
    tab3: 'Omgeving',
    tab4: 'Afronden',
    stepTitles: [
      'Stap 1 van 4 — Organisatie & Contact',
      'Stap 2 van 4 — Team, Gebruik & Doelstellingen',
      'Stap 3 van 4 — Omgeving, Integraties & Beveiliging',
      'Stap 4 van 4 — Toelichting & Indienen',
    ],
    s1Title: 'Persoonlijke & Bedrijfsgegevens',
    s1Sub: 'Deze gegevens gebruiken we om je zakelijke beheerdersaccount aan te maken.',
    lblFullName: 'Volledige Naam',
    lblJobTitle: 'Functietitel / Rol',
    lblEmail: 'Zakelijk e-mailadres',
    noPersonalMail: 'Geen privé mail',
    lblPhone: 'Telefoonnummer',
    lblCompany: 'Bedrijfsnaam',
    lblWebsite: 'Bedrijfswebsite',
    lblIndustry: 'Branche / Sector',
    lblCompanySize: 'Bedrijfsgrootte',
    lblKvk: 'KvK / BTW-nummer',
    lblCountry: 'Land van vestiging',
    optional: '(optioneel)',
    optSelect: 'Maak een keuze...',
    optOptional: 'Optioneel — maak een keuze',
    s2Title: 'Team, Gebruik & CRM-doelstellingen',
    s2Sub: 'Geef aan welke teams en modules je wilt activeren in jouw CRMos-omgeving.',
    lblSeats: 'Verwacht aantal CRMos-gebruikers',
    lblDepartments: 'Welke afdelingen gaan met CRMos werken?',
    lblModules: 'Welke functionaliteiten zijn het belangrijkst?',
    lblCurrentCrm: 'Huidige CRM / werkwijze',
    lblTimeline: 'Gewenste livegang',
    s3Title: 'Omgeving, Integraties & Beveiliging',
    s3Sub: 'Configureer je eigen afgeschermde workspace, gewenste koppelingen en compliance-eisen.',
    lblSubdomain: 'Gewenst adres voor jouw bedrijfsomgeving',
    available: 'Beschikbaar',
    subdomainHint: 'Alleen kleine letters, cijfers en streepjes. Je kunt later ook een eigen custom domein koppelen.',
    lblRegion: 'Data-opslaglocatie (Datacentrum)',
    lblIntegrations: 'Gewenste koppelingen & integraties',
    lblMigration: 'Wil je bestaande klantdata migreren?',
    migrationSub: 'Bijv. contacten, bedrijven of dealhistorie vanuit Excel of een ander CRM.',
    lblVolume: 'Geschat aantal records / contacten',
    lblMigrationMethod: 'Gewenste aanpak',
    lblSecurityReqs: 'Specifieke beveiligings- & compliance-wensen',
    s4Title: 'Toelichting, Onboarding & Indienen',
    s4Sub: 'Voeg eventuele specifieke wensen toe en controleer je samenvatting voordat je de aanvraag verstuurt.',
    lblOnboarding: 'Hoe wil je het liefst starten na goedkeuring?',
    lblPrefDay: 'Voorkeursdag voor kennismaking',
    lblPrefTime: 'Voorkeurstijdstip',
    lblUseCase: 'Waarvoor wil je CRMos gebruiken?',
    lblSource: 'Hoe heb je CRMos gevonden?',
    summaryTitle: 'Overzicht van je aanvraag',
    editBtn: 'Aanpassen',
    isolationNotice:
      'Na goedkeuring ontvang je je eigen geïsoleerde bedrijfsomgeving. Je ziet uitsluitend je eigen data en nooit contacten van andere gebruikers.',
    termsPrefix: 'Ik ga akkoord met de',
    termsLink: 'Algemene Voorwaarden',
    termsMid: 'en het',
    privacyLink: 'Privacybeleid',
    termsSuffix: 'Je kunt beide documenten per e-mail opvragen.',
    updatesOpt: 'Houd mij op de hoogte van nieuwe CRMos-functies, integraties en productupdates (optioneel).',
    btnPrev: 'Vorige stap',
    btnNext: 'Volgende stap',
    btnSubmit: 'Toegangsaanvraag indienen',
    submitting: 'Aanvraag verwerken...',
    alreadyAccount: 'Heb je al een account?',
    loginLink: 'Log hier in',
    menuOverview: 'Terug naar home',
    menuSecurity: 'Beveiliging & Isolatie',
    menuTerms: 'Voorwaarden & Privacy',
    menuActivate: 'Goedgekeurd account activeren',
    errRequired: 'Dit veld is verplicht.',
    errEmailFormat: 'Voer een geldig e-mailadres in.',
    errPersonalEmail: 'Gebruik een zakelijk e-mailadres (geen privé-aanbieder zoals Gmail of Hotmail).',
    errSubdomain: 'Voer een geldige omgevingsnaam in (minimaal 3 tekens, letters/cijfers/streepje).',
    errSelectDept: 'Selecteer minimaal één afdeling.',
    errSelectModule: 'Kies minimaal één functionaliteit.',
    errTerms: 'Je dient akkoord te gaan met de voorwaarden om de aanvraag in te dienen.',
    errBanner: 'Controleer de gemarkeerde velden voordat je verdergaat.',
    successTitle: 'Toegangsaanvraag ontvangen!',
    submittedDetails: 'Ingediende configuratie',
    copyBtn: 'Kopieer overzicht',
    copiedBtn: 'Gekopieerd!',
    newRequestBtn: 'Nieuwe aanvraag starten',
    checkStatusBtn: 'Status controleren / Account activeren',
  },
  en: {
    badgeText: 'Isolated B2B Workspace',
    pageTitle: 'Request Access to CRMos',
    pageSubtitle:
      'Tell us more about your organization and requirements so we can provision a tailored, fully isolated workspace for your team.',
    activateTitle: 'Activate Approved Account',
    activateSubtitle:
      'Has your business request been approved? Choose a password below to activate your isolated CRMos workspace.',
    modeRequest: 'Request access',
    modeActivate: 'Activate account',
    tab1: 'Organization',
    tab2: 'Team & Goals',
    tab3: 'Workspace',
    tab4: 'Review',
    stepTitles: [
      'Step 1 of 4 — Organization & Contact',
      'Step 2 of 4 — Team, Usage & Goals',
      'Step 3 of 4 — Workspace, Integrations & Security',
      'Step 4 of 4 — Notes & Submit',
    ],
    s1Title: 'Personal & Company Details',
    s1Sub: 'We use these details to set up your business administrator account.',
    lblFullName: 'Full Name',
    lblJobTitle: 'Job Title / Role',
    lblEmail: 'Work Email Address',
    noPersonalMail: 'No personal email',
    lblPhone: 'Phone Number',
    lblCompany: 'Company Name',
    lblWebsite: 'Company Website',
    lblIndustry: 'Industry / Sector',
    lblCompanySize: 'Company Size',
    lblKvk: 'Chamber of Commerce / VAT ID',
    lblCountry: 'Country',
    optional: '(optional)',
    optSelect: 'Select an option...',
    optOptional: 'Optional — select an option',
    s2Title: 'Team, Usage & CRM Goals',
    s2Sub: 'Indicate which teams and modules you would like enabled in your CRMos environment.',
    lblSeats: 'Expected number of CRMos users',
    lblDepartments: 'Which departments will use CRMos?',
    lblModules: 'Which features are most important?',
    lblCurrentCrm: 'Current CRM / Workflow',
    lblTimeline: 'Target Go-Live Timeline',
    s3Title: 'Workspace, Integrations & Security',
    s3Sub: 'Configure your dedicated workspace URL, integrations, and compliance requirements.',
    lblSubdomain: 'Preferred Workspace Address',
    available: 'Available',
    subdomainHint: 'Lowercase letters, numbers, and hyphens only. Custom domains can be linked later.',
    lblRegion: 'Data Storage Region (Datacenter)',
    lblIntegrations: 'Desired Integrations',
    lblMigration: 'Do you need to migrate existing customer data?',
    migrationSub: 'E.g. contacts, accounts, or deal history from spreadsheets or another CRM.',
    lblVolume: 'Estimated number of records / contacts',
    lblMigrationMethod: 'Preferred approach',
    lblSecurityReqs: 'Specific Security & Compliance Requirements',
    s4Title: 'Notes, Onboarding & Submit',
    s4Sub: 'Add any specific requirements and review your summary before submitting.',
    lblOnboarding: 'How would you like to get started after approval?',
    lblPrefDay: 'Preferred Day for Intro Call',
    lblPrefTime: 'Preferred Time Slot',
    lblUseCase: 'What do you want to use CRMos for?',
    lblSource: 'How did you hear about CRMos?',
    summaryTitle: 'Request Summary',
    editBtn: 'Edit',
    isolationNotice:
      'Upon approval, you will receive your own isolated company environment. You will exclusively see your own data and never contacts from other users.',
    termsPrefix: 'I agree to the',
    termsLink: 'Terms of Service',
    termsMid: 'and',
    privacyLink: 'Privacy Policy',
    termsSuffix: 'Both documents can be requested by email.',
    updatesOpt: 'Keep me updated on new CRMos features, integrations, and product releases (optional).',
    btnPrev: 'Previous step',
    btnNext: 'Next step',
    btnSubmit: 'Submit Access Request',
    submitting: 'Processing request...',
    alreadyAccount: 'Already have an account?',
    loginLink: 'Log in here',
    menuOverview: 'Back to home',
    menuSecurity: 'Security & Isolation',
    menuTerms: 'Terms & Privacy',
    menuActivate: 'Activate approved account',
    errRequired: 'This field is required.',
    errEmailFormat: 'Please enter a valid email address.',
    errPersonalEmail: 'Please use a work email address (free providers like Gmail or Hotmail are not accepted).',
    errSubdomain: 'Enter a valid workspace name (at least 3 characters, letters/numbers/hyphens).',
    errSelectDept: 'Please select at least one department.',
    errSelectModule: 'Please select at least one feature.',
    errTerms: 'You must agree to the terms to submit your request.',
    errBanner: 'Please check the highlighted fields before continuing.',
    successTitle: 'Access Request Received!',
    submittedDetails: 'Submitted Configuration',
    copyBtn: 'Copy summary',
    copiedBtn: 'Copied!',
    newRequestBtn: 'Start new request',
    checkStatusBtn: 'Check status / Activate account',
  },
} as const;

function sanitizeSubdomain(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialMode: RegisterMode = searchParams.get('mode') === 'activate' ? 'activate' : 'request';
  const initialEmail = searchParams.get('email') || '';
  const selectedPlan = searchParams.get('plan');

  const { registerWithEmailAction } = useAuthStore();
  const { language, setLanguage } = useLanguageStore();
  const { theme, toggleTheme } = useThemeStore();

  const lang: Language = language === 'en' ? 'en' : 'nl';
  const t = I18N[lang];
  const isDark = theme === 'dark';
  const hasFirebase = isFirebaseConfigured();

  // Top-level UI state
  const [mode, setMode] = useState<RegisterMode>(initialMode);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [loginTenantInput, setLoginTenantInput] = useState('');
  const [loginTenantFeedback, setLoginTenantFeedback] = useState('');

  // Step 1 state
  const [currentStep, setCurrentStep] = useState(1);
  const [fullName, setFullName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [workEmail, setWorkEmail] = useState(initialEmail);
  const [phoneCode, setPhoneCode] = useState('+31');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [website, setWebsite] = useState('');
  const [industry, setIndustry] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [kvkNumber, setKvkNumber] = useState('');
  const [country, setCountry] = useState('Nederland');

  // Step 2 state
  const [seatCount, setSeatCount] = useState('1 - 5 gebruikers');
  const [departments, setDepartments] = useState<string[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [currentCrm, setCurrentCrm] = useState('Nog geen / Excel & Spreadsheets');
  const [timeline, setTimeline] = useState('Zo snel mogelijk (< 2 weken)');

  // Step 3 state
  const [subdomain, setSubdomain] = useState('');
  const [subdomainManuallyEdited, setSubdomainManuallyEdited] = useState(false);
  const [dataRegion, setDataRegion] = useState('EU — Amsterdam (NL) [AVG/GDPR]');
  const [integrations, setIntegrations] = useState<string[]>([]);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [migrationVolume, setMigrationVolume] = useState('Minder dan 1.000');
  const [migrationMethod, setMigrationMethod] = useState('Zelf importeren (CSV/Excel)');
  const [securityRequirements, setSecurityRequirements] = useState<string[]>(['Verplichte 2FA']);

  // Step 4 state
  const [onboardingType, setOnboardingType] = useState('Zelfstandig verkennen');
  const [preferredDay, setPreferredDay] = useState('Geen voorkeur');
  const [preferredTime, setPreferredTime] = useState('Ochtend (09:00 - 12:00)');
  const [useCase, setUseCase] = useState('');
  const [referralSource, setReferralSource] = useState('Niet opgegeven');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptUpdates, setAcceptUpdates] = useState(false);

  // Validation & Submission state
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Activation mode state
  const [activatePassword, setActivatePassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [activateError, setActivateError] = useState('');

  const clearError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setBannerError('');
  };

  const toggleArrayValue = (list: string[], value: string, setter: (next: string[]) => void, errKey?: string) => {
    if (errKey) clearError(errKey);
    setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  };

  const handleCompanyNameChange = (val: string) => {
    setCompanyName(val);
    clearError('companyName');
    if (!subdomainManuallyEdited || subdomain.trim() === '') {
      setSubdomain(sanitizeSubdomain(val));
      clearError('subdomain');
    }
  };

  const handleSubdomainChange = (val: string) => {
    setSubdomainManuallyEdited(true);
    setSubdomain(sanitizeSubdomain(val));
    clearError('subdomain');
  };

  const handleWorkEmailChange = (val: string) => {
    setWorkEmail(val);
    clearError('workEmail');
    if (val.includes('@') && val.includes('.')) {
      const check = validateBusinessEmail(val);
      if (!check.isValid) {
        setFieldErrors((prev) => ({
          ...prev,
          workEmail: check.error?.includes('Gratis') ? t.errPersonalEmail : t.errEmailFormat,
        }));
      }
    }
  };

  const validateStep = (step: number): boolean => {
    const errors: Record<string, string> = {};

    if (step === 1) {
      if (!fullName.trim()) errors.fullName = t.errRequired;
      if (!jobTitle.trim()) errors.jobTitle = t.errRequired;
      if (!phone.trim()) errors.phone = t.errRequired;
      if (!companyName.trim()) errors.companyName = t.errRequired;
      if (!industry) errors.industry = t.errRequired;
      if (!companySize) errors.companySize = t.errRequired;

      if (!workEmail.trim()) {
        errors.workEmail = t.errRequired;
      } else {
        const emailCheck = validateBusinessEmail(workEmail);
        if (!emailCheck.isValid) {
          errors.workEmail = emailCheck.error?.includes('Gratis') ? t.errPersonalEmail : t.errEmailFormat;
        }
      }
    }

    if (step === 2) {
      if (departments.length === 0) errors.departments = t.errSelectDept;
      if (modules.length === 0) errors.modules = t.errSelectModule;
    }

    if (step === 3) {
      const cleaned = sanitizeSubdomain(subdomain);
      setSubdomain(cleaned);
      if (cleaned.length < 3) errors.subdomain = t.errSubdomain;
    }

    if (step === 4) {
      if (!acceptTerms) errors.acceptTerms = t.errTerms;
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setBannerError(t.errBanner);
      return false;
    }

    setBannerError('');
    return true;
  };

  const nextStep = () => {
    if (!validateStep(currentStep)) return;
    if (currentStep < 4) {
      setCurrentStep((prev) => prev + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const prevStep = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
      setBannerError('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const jumpToStep = (targetStep: number) => {
    if (targetStep > currentStep) {
      for (let s = currentStep; s < targetStep; s++) {
        if (!validateStep(s)) return;
      }
    }
    setCurrentStep(targetStep);
    setBannerError('');
  };

  const summaryData = useMemo(() => {
    const cleanSub = sanitizeSubdomain(subdomain || companyName || 'workspace');
    const workspaceUrl = `https://${cleanSub}.crmos.one`;
    const migrationLabel = needsMigration
      ? `${lang === 'nl' ? 'Ja' : 'Yes'} (${migrationVolume} — ${migrationMethod})`
      : lang === 'nl'
        ? 'Nee (schone start)'
        : 'No (clean start)';
    const onboardingLabel =
      onboardingType !== 'Zelfstandig verkennen'
        ? `${onboardingType} (${preferredDay}, ${preferredTime})`
        : onboardingType;

    return {
      workspaceUrl,
      cleanSub,
      fullPhone: `${phoneCode} ${phone.trim()}`.trim(),
      migrationLabel,
      onboardingLabel,
      rows: [
        {
          k: lang === 'nl' ? 'Contactpersoon' : 'Contact',
          v: `${fullName.trim() || '-'} (${jobTitle.trim() || '-'})`,
        },
        {
          k: lang === 'nl' ? 'E-mail & Telefoon' : 'Email & Phone',
          v: `${workEmail.trim() || '-'} • ${phoneCode} ${phone.trim() || '-'}`,
        },
        {
          k: lang === 'nl' ? 'Organisatie' : 'Organization',
          v: `${companyName.trim() || '-'} (${companySize || '-'}, ${industry || '-'})`,
        },
        {
          k: lang === 'nl' ? 'Omgeving' : 'Workspace URL',
          v: workspaceUrl,
        },
        {
          k: lang === 'nl' ? 'Gebruikers & Teams' : 'Users & Teams',
          v: `${seatCount} — ${departments.join(', ') || '-'}`,
        },
        {
          k: 'Modules',
          v: modules.join(', ') || '-',
        },
        {
          k: lang === 'nl' ? 'Datacentrum' : 'Datacenter',
          v: dataRegion,
        },
        {
          k: lang === 'nl' ? 'Integraties' : 'Integrations',
          v: integrations.length ? integrations.join(', ') : lang === 'nl' ? 'Geen geselecteerd' : 'None selected',
        },
        {
          k: lang === 'nl' ? 'Datamigratie' : 'Data Migration',
          v: migrationLabel,
        },
        {
          k: lang === 'nl' ? 'Startvoorkeur' : 'Onboarding',
          v: onboardingLabel,
        },
      ],
    };
  }, [
    subdomain,
    companyName,
    needsMigration,
    lang,
    migrationVolume,
    migrationMethod,
    onboardingType,
    preferredDay,
    preferredTime,
    fullName,
    jobTitle,
    workEmail,
    phoneCode,
    phone,
    companySize,
    industry,
    seatCount,
    departments,
    modules,
    dataRegion,
    integrations,
  ]);

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    for (let s = 1; s <= 4; s++) {
      if (!validateStep(s)) {
        setCurrentStep(s);
        return;
      }
    }

    setIsSubmitting(true);
    setBannerError('');
    const refCode = generateAccessRequestReference();

    try {
      await submitAccessRequest({
        name: fullName.trim(),
        email: workEmail.trim(),
        companyName: companyName.trim(),
        referenceCode: refCode,
        planId: selectedPlan || undefined,
        roleRequested: 'agent',
        motivation: useCase.trim(),
        jobTitle: jobTitle.trim(),
        phone: summaryData.fullPhone,
        website: website.trim() || undefined,
        industry,
        companySize,
        kvkNumber: kvkNumber.trim() || undefined,
        country,
        seatCount,
        departments,
        modules,
        currentCrm,
        timeline,
        subdomain: summaryData.cleanSub,
        workspaceUrl: summaryData.workspaceUrl,
        dataRegion,
        integrations,
        needsMigration,
        migrationVolume: needsMigration ? migrationVolume : undefined,
        migrationMethod: needsMigration ? migrationMethod : undefined,
        securityRequirements,
        onboardingType,
        preferredDay: onboardingType !== 'Zelfstandig verkennen' ? preferredDay : undefined,
        preferredTime: onboardingType !== 'Zelfstandig verkennen' ? preferredTime : undefined,
        referralSource: referralSource !== 'Niet opgegeven' ? referralSource : undefined,
        acceptUpdates,
        language: lang,
      });

      setSubmittedRef(refCode);
      toast.success(
        lang === 'nl'
          ? 'Toegangsaanvraag ontvangen en real-time gesynchroniseerd!'
          : 'Access request received and synced in real time!'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      setBannerError(
        code === 'permission-denied'
          ? lang === 'nl'
            ? 'Er is al een toegangsaanvraag geregistreerd op dit zakelijke e-mailadres. Na goedkeuring kun je bovenaan via "Account activeren" direct je wachtwoord instellen.'
            : 'An access request already exists for this work email address. Once approved, switch to "Activate account" above to set your password.'
          : lang === 'nl'
            ? 'Verzenden is mislukt. Controleer je verbinding en probeer het opnieuw.'
            : 'Submission failed. Check your connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const copySummaryToClipboard = async () => {
    const text = [
      `CRMos Toegangsaanvraag (REF: ${submittedRef || 'CRMOS'})`,
      `----------------------------------------`,
      `Naam: ${fullName.trim()} (${jobTitle.trim()})`,
      `Bedrijf: ${companyName.trim()} | ${industry} | ${companySize}`,
      `E-mail: ${workEmail.trim()} | Tel: ${summaryData.fullPhone}`,
      `Workspace: ${summaryData.workspaceUrl} (${dataRegion})`,
      `Gebruikers: ${seatCount}`,
      `Afdelingen: ${departments.join(', ')}`,
      `Modules: ${modules.join(', ')}`,
      `Integraties: ${integrations.join(', ') || 'Geen'}`,
      `Migratie: ${summaryData.migrationLabel}`,
      `Onboarding: ${summaryData.onboardingLabel}`,
      `Toelichting: ${useCase.trim() || '-'}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const temp = document.createElement('textarea');
      temp.value = text;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      document.body.removeChild(temp);
    }
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const resetFormToStart = () => {
    setFullName('');
    setJobTitle('');
    setWorkEmail('');
    setPhone('');
    setCompanyName('');
    setWebsite('');
    setIndustry('');
    setCompanySize('');
    setKvkNumber('');
    setCountry('Nederland');
    setSeatCount('1 - 5 gebruikers');
    setDepartments([]);
    setModules([]);
    setCurrentCrm('Nog geen / Excel & Spreadsheets');
    setTimeline('Zo snel mogelijk (< 2 weken)');
    setSubdomain('');
    setSubdomainManuallyEdited(false);
    setDataRegion('EU — Amsterdam (NL) [AVG/GDPR]');
    setIntegrations([]);
    setNeedsMigration(false);
    setSecurityRequirements(['Verplichte 2FA']);
    setOnboardingType('Zelfstandig verkennen');
    setUseCase('');
    setReferralSource('Niet opgegeven');
    setAcceptTerms(false);
    setAcceptUpdates(false);
    setFieldErrors({});
    setBannerError('');
    setSubmittedRef(null);
    setCurrentStep(1);
    setMode('request');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivateError('');

    const emailCheck = validateBusinessEmail(workEmail);
    if (!emailCheck.isValid) {
      setActivateError(emailCheck.error || t.errPersonalEmail);
      return;
    }

    if (activatePassword.length < 6) {
      setActivateError(
        lang === 'nl'
          ? 'Het wachtwoord moet minimaal 6 tekens lang zijn.'
          : 'Password must be at least 6 characters long.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const resolvedName = fullName.trim();
      const resolvedCompany = companyName.trim();
      const result = await registerWithEmailAction(
        resolvedName || workEmail.split('@')[0],
        workEmail.trim(),
        activatePassword,
        resolvedCompany || 'CRMos Bedrijf',
        'agent'
      );

      if (!result) {
        toast.success(
          lang === 'nl'
            ? 'Controleer je inbox. Bevestig je e-mailadres en log daarna in.'
            : 'Check your inbox. Verify your email address and then log in.'
        );
        navigate('/login');
        return;
      }

      const { user: registeredUser } = result;
      const userVvcTag =
        registeredUser.vvc_tag ||
        `vvc-usr-${registeredUser.id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}`;

      if (!hasFirebase) {
        const nameParts = (resolvedName || workEmail.split('@')[0]).trim().split(/\s+/);
        useCRMStore.getState().addContact({
          id: `contact_usr_${registeredUser.id}`,
          first_name: nameParts[0] || 'Gebruiker',
          last_name: nameParts.slice(1).join(' ') || '',
          email: workEmail.trim(),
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
        setActivateError(
          'Er bestaat al een account met dit e-mailadres. Controleer je verificatiemail en log in, of herstel je wachtwoord op de inlogpagina.'
        );
      } else if (eObj.code === 'auth/weak-password') {
        setActivateError('Kies een sterker wachtwoord (minimaal 6 tekens).');
      } else {
        setActivateError(eObj.message || 'Activeren van je account is mislukt.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const progressPercent = Math.round((currentStep / 4) * 100);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased transition-colors duration-200 selection:bg-indigo-100 selection:text-indigo-900">
      {/* ==================== STICKY HEADER ==================== */}
      <header className="sticky top-0 z-40 w-full bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 transition-colors">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 group focus:outline-none">
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-indigo-600 via-blue-500 to-sky-300 p-0.5 shadow-sm group-hover:scale-105 transition-transform">
              <div className="w-full h-full rounded-full bg-white dark:bg-slate-900 flex items-center justify-center">
                <svg className="w-6 h-6" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle
                    cx="16"
                    cy="16"
                    r="11"
                    stroke="url(#crmosRegisterGrad)"
                    strokeWidth="2.5"
                    strokeDasharray="52 16"
                    strokeLinecap="round"
                  />
                  <circle cx="16" cy="16" r="6" stroke="url(#crmosRegisterGrad)" strokeWidth="2" opacity="0.75" />
                  <circle cx="16" cy="16" r="2.2" fill="#4F46E5" />
                  <defs>
                    <linearGradient
                      id="crmosRegisterGrad"
                      x1="4"
                      y1="4"
                      x2="28"
                      y2="28"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop stopColor="#3B82F6" />
                      <stop offset="1" stopColor="#6366F1" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>
            </div>
            <div className="flex items-center text-xl tracking-tight">
              <span className="font-bold text-slate-900 dark:text-white">CRM</span>
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">os</span>
              <span className="w-2 h-2 rounded-full bg-indigo-400 ml-1.5 inline-block animate-pulse" />
            </div>
          </Link>

          {/* Right controls: NL/EN, Theme, Menu */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div
              className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-full border border-slate-200 dark:border-slate-700"
              role="group"
              aria-label="Taalselectie"
            >
              <button
                type="button"
                onClick={() => setLanguage('nl')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-full transition-all ${
                  lang === 'nl'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                NL
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-full transition-all ${
                  lang === 'en'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-full text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
              aria-label="Wissel thema"
            >
              {isDark ? <Moon className="w-5 h-5 text-indigo-400" /> : <Sun className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
              aria-label="Menu openen"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Dropdown menu */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-lg">
            <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
              <div className="flex flex-col sm:flex-row gap-1 sm:gap-3">
                <Link
                  to="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-left px-3 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  {t.menuOverview}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setActiveModal('security');
                    setMobileMenuOpen(false);
                  }}
                  className="text-left px-3 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  {t.menuSecurity}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveModal('terms');
                    setMobileMenuOpen(false);
                  }}
                  className="text-left px-3 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  {t.menuTerms}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('activate');
                    setMobileMenuOpen(false);
                  }}
                  className="text-left px-3 py-2 rounded-xl text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 font-medium"
                >
                  {t.menuActivate}
                </button>
              </div>
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="px-4 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-center"
              >
                {t.loginLink}
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* ==================== MAIN CONTENT ==================== */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {/* Page title & badge */}
        <div className="text-center mb-6 sm:mb-8">
          <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900/70">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t.badgeText}</span>
            </span>
            {selectedPlan && (
              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/70 capitalize">
                Pakket: {selectedPlan}
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {mode === 'request' ? t.pageTitle : t.activateTitle}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
            {mode === 'request' ? t.pageSubtitle : t.activateSubtitle}
          </p>

          {/* Mode Pill Switcher (Request 4-step vs Activate Approved Account) */}
          <div className="mt-5 inline-flex items-center p-1 rounded-full bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('request');
                setActivateError('');
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                mode === 'request'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{t.modeRequest}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('activate');
                setBannerError('');
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                mode === 'activate'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{t.modeActivate}</span>
            </button>
          </div>
        </div>

        {/* ==================== MODE 2: ACTIVATE APPROVED ACCOUNT ==================== */}
        {mode === 'activate' ? (
          <div className="max-w-md mx-auto bg-white dark:bg-slate-900 rounded-3xl shadow-xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 space-y-5">
            {activateError && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 text-red-700 dark:text-red-300 text-xs sm:text-sm flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span>{activateError}</span>
              </div>
            )}

            <form onSubmit={handleActivateSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="activate-email"
                  className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  <Mail className="w-4 h-4 text-slate-400" />
                  <span>{lang === 'nl' ? 'Goedgekeurd zakelijk e-mailadres' : 'Approved work email'}</span>
                  <span className="text-red-500">*</span>
                </label>
                <input
                  id="activate-email"
                  type="email"
                  required
                  placeholder="naam@jouwbedrijf.nl"
                  value={workEmail}
                  onChange={(e) => handleWorkEmailChange(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-all"
                />
              </div>

              <div>
                <label
                  htmlFor="activate-password"
                  className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  <Lock className="w-4 h-4 text-slate-400" />
                  <span>{lang === 'nl' ? 'Kies een wachtwoord' : 'Choose a password'}</span>
                  <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id="activate-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder={lang === 'nl' ? 'Minimaal 6 tekens' : 'At least 6 characters'}
                    value={activatePassword}
                    onChange={(e) => setActivatePassword(e.target.value)}
                    className="w-full px-4 py-3 pr-11 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 px-6 rounded-full bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500 text-sm font-semibold shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>
                  {isSubmitting
                    ? lang === 'nl'
                      ? 'Account activeren...'
                      : 'Activating account...'
                    : lang === 'nl'
                      ? 'Account activeren met e-mail'
                      : 'Activate account with email'}
                </span>
              </button>
            </form>

            <div className="pt-2 text-center text-sm text-slate-500 dark:text-slate-400">
              <span>{t.alreadyAccount}</span>
              <Link to="/login" className="font-semibold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 ml-1">
                {t.loginLink}
              </Link>
            </div>
          </div>
        ) : submittedRef ? (
          /* ==================== SUCCESS / CONFIRMATION SCREEN ==================== */
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-10 text-center space-y-6">
            <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Check className="w-8 h-8 stroke-[2.5]" />
            </div>

            <div className="space-y-2">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                REF: {submittedRef}
              </span>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{t.successTitle}</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {lang === 'nl'
                  ? `Bedankt ${fullName.trim()}! Ons onboardingteam beoordeelt je aanvraag en richt jouw geïsoleerde omgeving (${summaryData.workspaceUrl}) in. Je ontvangt binnen 1 werkdag bericht op ${workEmail.trim()}.`
                  : `Thank you ${fullName.trim()}! Our onboarding team is reviewing your request and provisioning your isolated workspace (${summaryData.workspaceUrl}). You will hear from us within 1 business day at ${workEmail.trim()}.`}
              </p>
            </div>

            {/* Submitted configuration summary */}
            <div className="text-left p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t.submittedDetails}
                </span>
                <button
                  type="button"
                  onClick={copySummaryToClipboard}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedSummary ? t.copiedBtn : t.copyBtn}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {summaryData.rows.map((row) => (
                  <div key={row.k} className="flex flex-col">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      {row.k}
                    </span>
                    <span className="text-slate-800 dark:text-slate-200 font-medium break-words mt-0.5">
                      {row.v}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Next steps timeline */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
              <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">1. Verificatie</div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  We controleren je zakelijke gegevens en gewenste modules.
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">2. Isolatie &amp; Setup</div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Je eigen tenant-omgeving en subdomein worden afgeschermd klaargezet.
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">3. Activatielink</div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Na goedkeuring activeer je jouw account direct met je zakelijke e-mailadres.
                </p>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSubmittedRef(null);
                  setMode('activate');
                }}
                className="px-6 py-3 rounded-full bg-slate-900 dark:bg-indigo-600 text-white text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                {t.checkStatusBtn}
              </button>
              <button
                type="button"
                onClick={resetFormToStart}
                className="px-6 py-3 rounded-full border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {t.newRequestBtn}
              </button>
            </div>
          </div>
        ) : (
          /* ==================== 4-STEP EXTENDED ACCESS REQUEST CARD ==================== */
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden transition-colors">
            {/* Step progress header */}
            <div className="px-5 sm:px-8 pt-6 pb-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {t.stepTitles[currentStep - 1]}
                </span>
                <span className="text-indigo-600 dark:text-indigo-400 font-semibold">{progressPercent}%</span>
              </div>
              <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden mb-4">
                <div
                  className="h-full bg-gradient-to-r from-indigo-600 to-blue-500 rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Clickable step tabs */}
              <div className="grid grid-cols-4 gap-2">
                {[
                  { step: 1, label: t.tab1 },
                  { step: 2, label: t.tab2 },
                  { step: 3, label: t.tab3 },
                  { step: 4, label: t.tab4 },
                ].map(({ step, label }) => {
                  const isActive = step === currentStep;
                  const isDone = step < currentStep;
                  return (
                    <button
                      key={step}
                      type="button"
                      onClick={() => jumpToStep(step)}
                      className={
                        isActive
                          ? 'flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition-all bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-200 dark:ring-slate-700'
                          : isDone
                            ? 'flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition-all text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/40'
                            : 'flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-medium transition-all text-slate-500 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60'
                      }
                    >
                      <span
                        className={
                          isActive
                            ? 'w-5 h-5 rounded-full bg-slate-900 dark:bg-indigo-500 text-white flex items-center justify-center text-[11px] font-bold'
                            : isDone
                              ? 'w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[11px] font-bold'
                              : 'w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[11px] font-bold'
                        }
                      >
                        {isDone ? '✓' : step}
                      </span>
                      <span className="hidden sm:inline truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Error banner */}
            {bannerError && (
              <div
                role="alert"
                className="mx-5 sm:mx-8 mt-5 p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 text-red-700 dark:text-red-300 text-sm flex items-start gap-2.5"
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-500" />
                <span>{bannerError}</span>
              </div>
            )}

            <form onSubmit={handleRequestSubmit} noValidate className="p-5 sm:p-8">
              {/* ==================== STEP 1: ORGANIZATION & CONTACT ==================== */}
              {currentStep === 1 && (
                <section className="space-y-5">
                  <div className="pb-1">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.s1Title}</h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t.s1Sub}</p>
                  </div>

                  {/* Full Name & Job Title */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="fullName"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        <User className="w-4 h-4 text-slate-400" />
                        <span>{t.lblFullName}</span>
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        id="fullName"
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          clearError('fullName');
                        }}
                        placeholder="bijv. Jan Jansen"
                        className={`w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 transition-all ${
                          fieldErrors.fullName
                            ? 'border-red-500 focus:border-red-500 focus:ring-red-500/30'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/40 focus:border-indigo-500'
                        }`}
                      />
                      {fieldErrors.fullName && <p className="text-xs text-red-500 mt-1">{fieldErrors.fullName}</p>}
                    </div>

                    <div>
                      <label
                        htmlFor="jobTitle"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        <Briefcase className="w-4 h-4 text-slate-400" />
                        <span>{t.lblJobTitle}</span>
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        id="jobTitle"
                        value={jobTitle}
                        onChange={(e) => {
                          setJobTitle(e.target.value);
                          clearError('jobTitle');
                        }}
                        placeholder="bijv. Directeur / Sales Manager"
                        className={`w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 transition-all ${
                          fieldErrors.jobTitle
                            ? 'border-red-500 focus:border-red-500 focus:ring-red-500/30'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/40 focus:border-indigo-500'
                        }`}
                      />
                      {fieldErrors.jobTitle && <p className="text-xs text-red-500 mt-1">{fieldErrors.jobTitle}</p>}
                    </div>
                  </div>

                  {/* Work Email & Phone */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="workEmail"
                          className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200"
                        >
                          <Mail className="w-4 h-4 text-slate-400" />
                          <span>{t.lblEmail}</span>
                          <span className="text-red-500">*</span>
                        </label>
                        <span className="text-xs text-slate-400 dark:text-slate-500">{t.noPersonalMail}</span>
                      </div>
                      <input
                        type="email"
                        id="workEmail"
                        value={workEmail}
                        onChange={(e) => handleWorkEmailChange(e.target.value)}
                        placeholder="naam@jouwbedrijf.nl"
                        className={`w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 transition-all ${
                          fieldErrors.workEmail
                            ? 'border-red-500 focus:border-red-500 focus:ring-red-500/30'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/40 focus:border-indigo-500'
                        }`}
                      />
                      {fieldErrors.workEmail && <p className="text-xs text-red-500 mt-1">{fieldErrors.workEmail}</p>}
                    </div>

                    <div>
                      <label
                        htmlFor="phone"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        <Phone className="w-4 h-4 text-slate-400" />
                        <span>{t.lblPhone}</span>
                        <span className="text-red-500">*</span>
                      </label>
                      <div className="flex gap-2">
                        <select
                          id="phoneCode"
                          aria-label="Landcode"
                          value={phoneCode}
                          onChange={(e) => setPhoneCode(e.target.value)}
                          className="w-24 px-2.5 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
                        >
                          <option value="+31">NL +31</option>
                          <option value="+32">BE +32</option>
                          <option value="+49">DE +49</option>
                          <option value="+44">UK +44</option>
                          <option value="+33">FR +33</option>
                          <option value="+1">US +1</option>
                        </select>
                        <input
                          type="tel"
                          id="phone"
                          value={phone}
                          onChange={(e) => {
                            setPhone(e.target.value);
                            clearError('phone');
                          }}
                          placeholder="6 12345678"
                          className={`flex-1 min-w-0 px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 transition-all ${
                            fieldErrors.phone
                              ? 'border-red-500 focus:border-red-500 focus:ring-red-500/30'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/40 focus:border-indigo-500'
                          }`}
                        />
                      </div>
                      {fieldErrors.phone && <p className="text-xs text-red-500 mt-1">{fieldErrors.phone}</p>}
                    </div>
                  </div>

                  <hr className="border-slate-100 dark:border-slate-800 my-1" />

                  {/* Company Name & Website */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="companyName"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        <Building2 className="w-4 h-4 text-slate-400" />
                        <span>{t.lblCompany}</span>
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        id="companyName"
                        value={companyName}
                        onChange={(e) => handleCompanyNameChange(e.target.value)}
                        placeholder="bijv. Jansen BV"
                        className={`w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 transition-all ${
                          fieldErrors.companyName
                            ? 'border-red-500 focus:border-red-500 focus:ring-red-500/30'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/40 focus:border-indigo-500'
                        }`}
                      />
                      {fieldErrors.companyName && (
                        <p className="text-xs text-red-500 mt-1">{fieldErrors.companyName}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="website"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        <Globe className="w-4 h-4 text-slate-400" />
                        <span>{t.lblWebsite}</span>
                      </label>
                      <input
                        type="url"
                        id="website"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        placeholder="https://www.jouwbedrijf.nl"
                        className="w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-all"
                      />
                    </div>
                  </div>

                  {/* Industry & Company Size */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="industry"
                        className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        <span>{t.lblIndustry}</span> <span className="text-red-500">*</span>
                      </label>
                      <select
                        id="industry"
                        value={industry}
                        onChange={(e) => {
                          setIndustry(e.target.value);
                          clearError('industry');
                        }}
                        className={`w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 transition-all ${
                          fieldErrors.industry
                            ? 'border-red-500 focus:border-red-500 focus:ring-red-500/30'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/40 focus:border-indigo-500'
                        }`}
                      >
                        <option value="">{t.optSelect}</option>
                        {INDUSTRY_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      {fieldErrors.industry && <p className="text-xs text-red-500 mt-1">{fieldErrors.industry}</p>}
                    </div>

                    <div>
                      <label
                        htmlFor="companySize"
                        className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        <span>{t.lblCompanySize}</span> <span className="text-red-500">*</span>
                      </label>
                      <select
                        id="companySize"
                        value={companySize}
                        onChange={(e) => {
                          setCompanySize(e.target.value);
                          clearError('companySize');
                        }}
                        className={`w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 transition-all ${
                          fieldErrors.companySize
                            ? 'border-red-500 focus:border-red-500 focus:ring-red-500/30'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/40 focus:border-indigo-500'
                        }`}
                      >
                        <option value="">{t.optSelect}</option>
                        {COMPANY_SIZE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      {fieldErrors.companySize && (
                        <p className="text-xs text-red-500 mt-1">{fieldErrors.companySize}</p>
                      )}
                    </div>
                  </div>

                  {/* KvK & Country */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="kvkNumber"
                        className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        <span>{t.lblKvk}</span>
                        <span className="text-xs font-normal text-slate-400 ml-1">{t.optional}</span>
                      </label>
                      <input
                        type="text"
                        id="kvkNumber"
                        value={kvkNumber}
                        onChange={(e) => setKvkNumber(e.target.value)}
                        placeholder="bijv. 12345678"
                        className="w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-all"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="country"
                        className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        <span>{t.lblCountry}</span>
                      </label>
                      <select
                        id="country"
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-all"
                      >
                        {COUNTRY_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </section>
              )}

              {/* ==================== STEP 2: TEAM, USAGE & GOALS ==================== */}
              {currentStep === 2 && (
                <section className="space-y-6">
                  <div className="pb-1">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.s2Title}</h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t.s2Sub}</p>
                  </div>

                  {/* Seat count cards */}
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      <span>{t.lblSeats}</span> <span className="text-red-500">*</span>
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {SEAT_OPTIONS.map((opt) => {
                        const checked = seatCount === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setSeatCount(opt.value)}
                            className={`p-3 rounded-2xl border text-center transition-all ${
                              checked
                                ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/60 ring-2 ring-indigo-500/20'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <div className="text-sm font-bold text-slate-900 dark:text-white">{opt.label}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{opt.tier}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Departments chips */}
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      <span>{t.lblDepartments}</span> <span className="text-red-500">*</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {DEPARTMENT_OPTIONS.map((dept) => {
                        const checked = departments.includes(dept);
                        return (
                          <button
                            key={dept}
                            type="button"
                            onClick={() => toggleArrayValue(departments, dept, setDepartments, 'departments')}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium border transition-all ${
                              checked
                                ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                            }`}
                          >
                            {dept}
                          </button>
                        );
                      })}
                    </div>
                    {fieldErrors.departments && (
                      <p className="text-xs text-red-500 mt-1.5">{fieldErrors.departments}</p>
                    )}
                  </div>

                  {/* Modules cards */}
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      <span>{t.lblModules}</span> <span className="text-red-500">*</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {MODULE_OPTIONS.map((mod) => {
                        const checked = modules.includes(mod.value);
                        return (
                          <label
                            key={mod.value}
                            className={`cursor-pointer flex items-start gap-3 p-3.5 rounded-2xl border transition-all ${
                              checked
                                ? 'border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/40'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 hover:border-indigo-300 dark:hover:border-indigo-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleArrayValue(modules, mod.value, setModules, 'modules')}
                              className="mt-0.5 w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
                            />
                            <div>
                              <div className="text-sm font-semibold text-slate-900 dark:text-white">{mod.value}</div>
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {lang === 'nl' ? mod.descNl : mod.descEn}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                    {fieldErrors.modules && <p className="text-xs text-red-500 mt-1.5">{fieldErrors.modules}</p>}
                  </div>

                  {/* Current CRM & Timeline */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="currentCrm"
                        className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        {t.lblCurrentCrm}
                      </label>
                      <select
                        id="currentCrm"
                        value={currentCrm}
                        onChange={(e) => setCurrentCrm(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
                      >
                        {CURRENT_CRM_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="timeline"
                        className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        {t.lblTimeline}
                      </label>
                      <select
                        id="timeline"
                        value={timeline}
                        onChange={(e) => setTimeline(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
                      >
                        {TIMELINE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </section>
              )}

              {/* ==================== STEP 3: WORKSPACE, INTEGRATIONS & SECURITY ==================== */}
              {currentStep === 3 && (
                <section className="space-y-6">
                  <div className="pb-1">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.s3Title}</h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t.s3Sub}</p>
                  </div>

                  {/* Subdomain */}
                  <div>
                    <label
                      htmlFor="subdomain"
                      className="flex items-center justify-between text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                    >
                      <span>
                        <span>{t.lblSubdomain}</span> <span className="text-red-500">*</span>
                      </span>
                      <span className="text-xs font-normal text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        <span>{t.available}</span>
                      </span>
                    </label>
                    <div
                      className={`flex items-stretch rounded-2xl border bg-slate-50/70 dark:bg-slate-800/70 focus-within:ring-2 focus-within:bg-white dark:focus-within:bg-slate-800 overflow-hidden transition-all ${
                        fieldErrors.subdomain
                          ? 'border-red-500 focus-within:border-red-500 focus-within:ring-red-500/30'
                          : 'border-slate-200 dark:border-slate-700 focus-within:ring-indigo-500/40 focus-within:border-indigo-500'
                      }`}
                    >
                      <span className="hidden sm:flex items-center pl-4 pr-1 text-xs text-slate-400 select-none">
                        https://
                      </span>
                      <input
                        type="text"
                        id="subdomain"
                        value={subdomain}
                        onChange={(e) => handleSubdomainChange(e.target.value)}
                        placeholder="jouwbedrijf"
                        className="flex-1 min-w-0 px-3 sm:px-1 py-3 bg-transparent text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
                      />
                      <span className="flex items-center px-4 bg-slate-100 dark:bg-slate-900/70 border-l border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400 select-none">
                        .crmos.one
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1.5">{t.subdomainHint}</p>
                    {fieldErrors.subdomain && <p className="text-xs text-red-500 mt-1">{fieldErrors.subdomain}</p>}
                  </div>

                  {/* Data Region */}
                  <div>
                    <label
                      htmlFor="dataRegion"
                      className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                    >
                      {t.lblRegion}
                    </label>
                    <select
                      id="dataRegion"
                      value={dataRegion}
                      onChange={(e) => setDataRegion(e.target.value)}
                      className="w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
                    >
                      {DATA_REGION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Desired Integrations */}
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      {t.lblIntegrations}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {INTEGRATION_OPTIONS.map((integ) => {
                        const checked = integrations.includes(integ);
                        return (
                          <button
                            key={integ}
                            type="button"
                            onClick={() => toggleArrayValue(integrations, integ, setIntegrations)}
                            className={`inline-flex items-center px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium border transition-all ${
                              checked
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                            }`}
                          >
                            {integ}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Data Migration */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">{t.lblMigration}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{t.migrationSub}</div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={needsMigration}
                          onChange={(e) => setNeedsMigration(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-indigo-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600" />
                      </label>
                    </div>

                    {needsMigration && (
                      <div className="pt-3 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="migrationVolume"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                          >
                            {t.lblVolume}
                          </label>
                          <select
                            id="migrationVolume"
                            value={migrationVolume}
                            onChange={(e) => setMigrationVolume(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white"
                          >
                            <option value="Minder dan 1.000">&lt; 1.000 contacten</option>
                            <option value="1.000 - 10.000">1.000 - 10.000 contacten</option>
                            <option value="10.000 - 50.000">10.000 - 50.000 contacten</option>
                            <option value="50.000+">50.000+ contacten</option>
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="migrationMethod"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                          >
                            {t.lblMigrationMethod}
                          </label>
                          <select
                            id="migrationMethod"
                            value={migrationMethod}
                            onChange={(e) => setMigrationMethod(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white"
                          >
                            <option value="Zelf importeren (CSV/Excel)">Zelf importeren via CSV / Excel</option>
                            <option value="Begeleide migratie door CRMos">Begeleide migratie door CRMos specialist</option>
                            <option value="API-koppeling">Koppeling via API</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Security & Compliance */}
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      {t.lblSecurityReqs}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {SECURITY_OPTIONS.map((sec) => {
                        const checked = securityRequirements.includes(sec.value);
                        return (
                          <label
                            key={sec.value}
                            className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/30 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                toggleArrayValue(securityRequirements, sec.value, setSecurityRequirements)
                              }
                              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
                            />
                            <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">{sec.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </section>
              )}

              {/* ==================== STEP 4: NOTES, ONBOARDING & REVIEW ==================== */}
              {currentStep === 4 && (
                <section className="space-y-6">
                  <div className="pb-1">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.s4Title}</h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t.s4Sub}</p>
                  </div>

                  {/* Onboarding preference */}
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      {t.lblOnboarding}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {ONBOARDING_OPTIONS.map((opt) => {
                        const checked = onboardingType === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setOnboardingType(opt.value)}
                            className={`h-full p-3.5 rounded-2xl border text-left transition-all ${
                              checked
                                ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 ring-2 ring-indigo-500/20'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-slate-300'
                            }`}
                          >
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">
                              {lang === 'nl' ? opt.titleNl : opt.titleEn}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {lang === 'nl' ? opt.descNl : opt.descEn}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Conditional preferred day/time */}
                  {onboardingType !== 'Zelfstandig verkennen' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/60">
                      <div>
                        <label
                          htmlFor="preferredDay"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          {t.lblPrefDay}
                        </label>
                        <select
                          id="preferredDay"
                          value={preferredDay}
                          onChange={(e) => setPreferredDay(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                        >
                          <option value="Geen voorkeur">Geen specifieke voorkeur</option>
                          <option value="Maandag">Maandag</option>
                          <option value="Dinsdag">Dinsdag</option>
                          <option value="Woensdag">Woensdag</option>
                          <option value="Donderdag">Donderdag</option>
                          <option value="Vrijdag">Vrijdag</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="preferredTime"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          {t.lblPrefTime}
                        </label>
                        <select
                          id="preferredTime"
                          value={preferredTime}
                          onChange={(e) => setPreferredTime(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                        >
                          <option value="Ochtend (09:00 - 12:00)">Ochtend (09:00 - 12:00)</option>
                          <option value="Middag (13:00 - 17:00)">Middag (13:00 - 17:00)</option>
                          <option value="Einde middag (16:00 - 18:00)">Einde middag (16:00 - 18:00)</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Use case textarea with 0/1000 counter */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="useCase" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        <span>{t.lblUseCase}</span>
                        <span className="text-xs font-normal text-slate-400 ml-1">{t.optional}</span>
                      </label>
                      <span className="text-xs text-slate-400">{useCase.length} / 1000</span>
                    </div>
                    <textarea
                      id="useCase"
                      rows={4}
                      maxLength={1000}
                      value={useCase}
                      onChange={(e) => setUseCase(e.target.value)}
                      placeholder="Beschrijf kort je team, huidige knelpunten, specifieke werkprocessen of vragen voor ons onboardingteam..."
                      className="w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-all resize-y"
                    />
                  </div>

                  {/* Referral source */}
                  <div>
                    <label
                      htmlFor="referralSource"
                      className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                    >
                      {t.lblSource}
                    </label>
                    <select
                      id="referralSource"
                      value={referralSource}
                      onChange={(e) => setReferralSource(e.target.value)}
                      className="w-full px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
                    >
                      <option value="Niet opgegeven">{t.optOptional}</option>
                      <option value="Google / Zoekmachine">Google / Zoekmachine</option>
                      <option value="LinkedIn">LinkedIn</option>
                      <option value="Aanbeveling / Netwerk">Aanbeveling van collega of netwerk</option>
                      <option value="Softwarevergelijker">Softwarevergelijker / Reviewsite</option>
                      <option value="Partner / Consultant">Partner / IT-consultant</option>
                      <option value="Anders">Anders</option>
                    </select>
                  </div>

                  {/* Live Request Summary */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <ClipboardList className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        <span>{t.summaryTitle}</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => jumpToStep(1)}
                        className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        {t.editBtn}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                      {summaryData.rows.map((row) => (
                        <div key={row.k} className="flex flex-col">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                            {row.k}
                          </span>
                          <span className="text-slate-800 dark:text-slate-200 font-medium break-words mt-0.5">
                            {row.v}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Blue Isolation Notice */}
                  <div className="p-4 rounded-2xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/70 flex items-start gap-3">
                    <Lock className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <p className="text-xs sm:text-sm text-blue-700 dark:text-blue-200 leading-relaxed">
                      {t.isolationNotice}
                    </p>
                  </div>

                  {/* Terms & Updates checkboxes */}
                  <div className="space-y-3">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptTerms}
                        onChange={(e) => {
                          setAcceptTerms(e.target.checked);
                          clearError('acceptTerms');
                        }}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-indigo-500"
                      />
                      <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        <span>{t.termsPrefix} </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setActiveModal('terms');
                          }}
                          className="underline font-medium text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400"
                        >
                          {t.termsLink}
                        </button>
                        <span> {t.termsMid} </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setActiveModal('privacy');
                          }}
                          className="underline font-medium text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400"
                        >
                          {t.privacyLink}
                        </button>
                        . <span>{t.termsSuffix}</span> <span className="text-red-500">*</span>
                      </span>
                    </label>
                    {fieldErrors.acceptTerms && (
                      <p className="text-xs text-red-500 pl-7">{fieldErrors.acceptTerms}</p>
                    )}

                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptUpdates}
                        onChange={(e) => setAcceptUpdates(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">{t.updatesOpt}</span>
                    </label>
                  </div>
                </section>
              )}

              {/* ==================== BOTTOM NAVIGATION BUTTONS ==================== */}
              <div className="mt-8 pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
                {currentStep > 1 && (
                  <button
                    type="button"
                    onClick={prevStep}
                    className="px-6 py-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all flex items-center justify-center gap-2"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>{t.btnPrev}</span>
                  </button>
                )}

                {currentStep < 4 ? (
                  <button
                    type="button"
                    onClick={nextStep}
                    className="sm:ml-auto px-7 py-3.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-sm font-semibold shadow-sm transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
                  >
                    <span>{t.btnNext}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="sm:ml-auto px-8 py-3.5 rounded-full bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500 text-sm font-semibold shadow-md transition-all flex items-center justify-center gap-2.5 active:scale-[0.99] disabled:opacity-60"
                  >
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>{isSubmitting ? t.submitting : t.btnSubmit}</span>
                  </button>
                )}
              </div>

              <div className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
                <span>{t.alreadyAccount}</span>
                <Link
                  to="/login"
                  className="font-semibold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 ml-1"
                >
                  {t.loginLink}
                </Link>
              </div>
            </form>
          </div>
        )}
      </main>

      {/* ==================== MODAL DIALOG (Terms / Privacy / Security / Login) ==================== */}
      {activeModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveModal(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {activeModal === 'terms'
                  ? lang === 'nl'
                    ? 'Algemene Voorwaarden (Samenvatting)'
                    : 'Terms of Service (Summary)'
                  : activeModal === 'privacy'
                    ? lang === 'nl'
                      ? 'Privacybeleid & AVG/GDPR'
                      : 'Privacy Policy & GDPR'
                    : activeModal === 'security'
                      ? lang === 'nl'
                        ? 'Geïsoleerde Bedrijfsomgeving'
                        : 'Isolated Company Environment'
                      : lang === 'nl'
                        ? 'Inloggen bij CRMos'
                        : 'Log in to CRMos'}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 overflow-y-auto text-sm text-slate-600 dark:text-slate-300 space-y-3 leading-relaxed">
              {activeModal === 'terms' && (
                <>
                  <p>
                    CRMos levert zakelijke software-as-a-service (SaaS) voor klantrelatiebeheer. Elke goedgekeurde
                    organisatie ontvangt een eigen geïsoleerde tenant-omgeving.
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li>
                      <strong>Eigendom van data:</strong> Jouw organisatie blijft te allen tijde 100% juridisch
                      eigenaar van alle ingevoerde klant- en bedrijfsgegevens.
                    </li>
                    <li>
                      <strong>Beschikbaarheid:</strong> Wij streven naar 99,9% uptime met geautomatiseerde dagelijkse
                      versleutelde back-ups.
                    </li>
                    <li>
                      <strong>Opvragen:</strong> Het volledige juridische document kan kosteloos per e-mail worden
                      opgevraagd via{' '}
                      <a href="mailto:info@crmos.one" className="underline text-indigo-600 dark:text-indigo-400">
                        info@crmos.one
                      </a>
                      .
                    </li>
                  </ul>
                </>
              )}

              {activeModal === 'privacy' && (
                <>
                  <p>
                    Wij verwerken persoonsgegevens strikt volgens de Europese Algemene Verordening Gegevensbescherming
                    (AVG/GDPR).
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li>
                      <strong>Geen datadeling:</strong> Jouw contacten en deals worden nooit gedeeld met andere
                      CRMos-klanten of derden en worden nooit gebruikt om externe modellen te trainen.
                    </li>
                    <li>
                      <strong>EU Data-opslag:</strong> Standaard worden alle gegevens versleuteld (AES-256) opgeslagen
                      in Europese datacenters.
                    </li>
                    <li>
                      <strong>Verwerkersovereenkomst:</strong> Op aanvraag leveren wij direct een ondertekende DPA mee.
                    </li>
                  </ul>
                </>
              )}

              {activeModal === 'security' && (
                <>
                  <p>
                    Elke CRMos-klant draait op een strikt gescheiden bedrijfsomgeving (`org_id`-isolatie op
                    database-regel-niveau) met eigen toegangsbeheer.
                  </p>
                  <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 text-xs">
                    Inclusief ondersteuning voor verplichte 2FA, SAML/Entra ID Single Sign-On, rolgebaseerde rechten
                    (RBAC) en volledige audit-logging.
                  </div>
                </>
              )}

              {activeModal === 'login' && (
                <>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Voer het subdomein van jouw bedrijfsomgeving in of ga direct naar het centrale CRMos-inlogscherm.
                  </p>
                  <div className="flex items-stretch rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden mt-2">
                    <input
                      type="text"
                      value={loginTenantInput}
                      onChange={(e) => setLoginTenantInput(sanitizeSubdomain(e.target.value))}
                      placeholder="jouwbedrijf"
                      className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none"
                    />
                    <span className="flex items-center px-3 bg-slate-100 dark:bg-slate-900 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      .crmos.one
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (loginTenantInput.length < 2) {
                        setLoginTenantFeedback('Doorsturen naar CRMos inlogpagina...');
                      } else {
                        setLoginTenantFeedback(`Omgeving ${loginTenantInput}.crmos.one openen...`);
                      }
                      setActiveModal(null);
                      navigate('/login');
                    }}
                    className="w-full mt-3 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
                  >
                    Doorgaan naar inloggen
                  </button>
                  {loginTenantFeedback && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-2">
                      {loginTenantFeedback}
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-5 py-2.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
              >
                {lang === 'nl' ? 'Sluiten' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
