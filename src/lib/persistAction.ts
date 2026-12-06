import { toast } from 'sonner';

export async function confirmWrite(operation: Promise<void>): Promise<boolean> {
  try {
    await operation;
    return true;
  } catch (error) {
    console.error('Wijziging niet opgeslagen', error);
    toast.error('Wijziging niet opgeslagen. Controleer je verbinding en toegangsrechten.');
    return false;
  }
}
