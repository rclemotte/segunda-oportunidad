'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { gs, parseGs } from '@/lib/format';
import type { ProductoMayorista } from '@/lib/mayoristas';
import { Aviso } from '@/components/ui/Aviso';
import { crearPedidoMayorista } from '../actions';

export function FormPedido({ producto: p, envioGs, departamentos }: { producto: ProductoMayorista; envioGs: number; departamentos: string[] }) {
  const router = useRouter();
  const [talle, setTalle] = useState(p.talles.length === 1 ? p.talles[0] : '');
  const [cantidad, setCantidad] = useState(1);
  const [precio, setPrecio] = useState(String(p.precio_sugerido_gs));
  const [c, setC] = useState({ nombre: '', telefono: '', direccion: '', ciudad: '', departamento: '', notas: '' });
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  const precioNum = parseGs(precio);
  const ganancia = (precioNum - p.precio_mayorista_gs) * cantidad;
  const total = precioNum * cantidad + envioGs;
  const campo = (k: keyof typeof c) => ({ value: c[k], onChange: (e: { target: { value: string } }) => setC({ ...c, [k]: e.target.value }) });

  const enviar = () =>
    start(async () => {
      setError('');
      if (p.talles.length && !talle) return setError('Elegí el talle');
      if (precioNum < p.precio_mayorista_gs) return setError(`El precio mínimo es ${gs(p.precio_mayorista_gs)}`);
      if (!c.nombre.trim() || !c.telefono.trim() || !c.direccion.trim() || !c.ciudad.trim()) return setError('Completá los datos de tu cliente');
      const r = await crearPedidoMayorista({
        productoId: p.id,
        talle,
        cantidad,
        precioVentaGs: precioNum,
        clienteNombre: c.nombre,
        clienteTelefono: c.telefono,
        direccion: c.direccion,
        ciudad: c.ciudad,
        departamento: c.departamento,
        notas: c.notas,
      });
      if (r.error) return setError(r.error);
      router.push('/mayoristas/pedidos?nuevo=1');
      router.refresh();
    });

  return (
    <section className="tarjeta space-y-4 p-5">
      <h2 className="font-extrabold text-violeta">Vender este producto</h2>
      {p.talles.length > 0 && (
        <div>
          <p className="etiqueta-campo">Talle</p>
          <div className="flex flex-wrap gap-2">
            {p.talles.map((t) => (
              <button key={t} type="button" className={`chip ${talle === t ? 'chip-activo' : ''}`} onClick={() => setTalle(t)}>{t}</button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className="etiqueta-campo">Cantidad</span>
          <select className="campo" value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))}>
            {Array.from({ length: Math.min(p.stock, 20) }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="etiqueta-campo">Tu precio por unidad</span>
          <input className="campo font-extrabold text-violeta" inputMode="numeric" value={precioNum ? precioNum.toLocaleString('es-PY').replace(/,/g, '.') : ''} onChange={(e) => setPrecio(e.target.value)} />
        </label>
      </div>
      <p className="etiqueta-campo -mb-2">Datos de tu cliente (para la entrega)</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <input className="campo" placeholder="Nombre y apellido" maxLength={80} {...campo('nombre')} />
        <input className="campo" placeholder="Celular" inputMode="tel" maxLength={30} {...campo('telefono')} />
        <input className="campo sm:col-span-2" placeholder="Dirección y referencia" maxLength={200} {...campo('direccion')} />
        <input className="campo" placeholder="Ciudad" maxLength={60} {...campo('ciudad')} />
        <select className="campo" {...campo('departamento')}>
          <option value="">Departamento</option>
          {departamentos.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <input className="campo sm:col-span-2" placeholder="Notas para la entrega (opcional)" maxLength={300} {...campo('notas')} />
      </div>
      <dl className="space-y-1 rounded-2xl bg-fondo p-4 text-sm">
        <div className="flex justify-between"><dt className="text-carbon-500">Cobramos a tu cliente</dt><dd className="font-bold">{gs(total)}</dd></div>
        <div className="flex justify-between text-[12px] text-carbon-500"><dt>({cantidad} × {gs(precioNum)} + envío {gs(envioGs)})</dt></div>
        <div className="flex justify-between text-lg font-extrabold text-ok"><dt>Tu ganancia</dt><dd>{gs(Math.max(0, ganancia))}</dd></div>
      </dl>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" className="btn-lima h-12 w-full" onClick={enviar} disabled={pendiente}>
        {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Enviar pedido
      </button>
      <p className="text-[12px] text-carbon-500">Pasamanos entrega y cobra contra entrega. Tu ganancia pasa a tu saldo cuando el cliente recibe.</p>
    </section>
  );
}
