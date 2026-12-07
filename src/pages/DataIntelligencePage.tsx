import { Link } from 'react-router-dom';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';

const steps = [
  ['Verdeel het werk', 'Wijs een postcodegebied toe aan een collega. Zo weet iedereen wie waar op pad gaat.'],
  ['Plan je bezoek', 'Zoek een adres op de kaart en bekijk de route ernaartoe.'],
  ['Leg de afspraak vast', 'Noteer hoe het bezoek ging. Je collega ziet bij het volgende contact wat er is afgesproken.'],
];

export function DataIntelligencePage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-20 sm:px-8 sm:py-28">
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">Met je team op pad</h1>
        <p className="mt-5 max-w-xl text-lg text-muted-foreground">Op de kaart zie je welke adressen bij jouw werkgebied horen en waar je nog langs wilt gaan.</p>
        <div className="my-12 grid gap-6 border-y border-border py-8 sm:grid-cols-3">
          {steps.map(([title, description]) => (
            <section key={title}>
              <h2 className="text-xl font-semibold">{title}</h2>
              <p className="mt-2 text-muted-foreground">{description}</p>
            </section>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <Button asChild><Link to="/register">Vraag toegang aan</Link></Button>
          <Link className="text-primary underline underline-offset-4" to="/solutions?tab=field-sales">Meer over de buitendienst</Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
