// Kořenová obrazovka záložky podle skupiny.
import { useSkupina } from '../../../skupina';
import Hledat from '../../../obrazovky/Hledat';
import Knihovna from '../../../obrazovky/Knihovna';
import Objevovat from '../../../obrazovky/Objevovat';
import Ulozene from '../../../obrazovky/Ulozene';

const OBRAZOVKY = { '(objevovat)': Objevovat, '(ulozene)': Ulozene, '(knihovna)': Knihovna, '(hledat)': Hledat };

export default function Index() {
  const Obrazovka = OBRAZOVKY[useSkupina()] || Objevovat;
  return <Obrazovka />;
}
