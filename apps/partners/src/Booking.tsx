import { useEffect,useState,type FormEvent,type ReactNode } from 'react'
import { CalendarDays,Check } from 'lucide-react'
import { supabase } from './supabase'
import './booking.css'

type Setup = { timezone: string; booking_horizon_days: number; services: {id:string; name:string}[] }
type Slot = { starts_at:string }

function dateBounds(zone:string, days:number) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date())
  const end = new Date(today + 'T00:00:00Z')
  end.setUTCDate(end.getUTCDate() + days)
  return {today, max:end.toISOString().slice(0,10)}
}

export function Booking({country,slug,contact}:{country:string;slug:string;contact:ReactNode}) {
  const [setup,setSetup] = useState<Setup|null>(null)
  const [retry,reload] = useState(0)
  const [failed,setFailed] = useState(false)
  useEffect(() => {
    if (contact) return
    let current = true
    setFailed(false)
    void (async () => {
      try {
        const args = {p_country_code:country,p_slug:slug}
        let result = await supabase.rpc('get_partner_booking_setup_v2',args)
        // Keep the Chile deployment usable during the database rollout.
        if (result.error?.code === 'PGRST202' && country === 'CL')
          result = await supabase.rpc('get_partner_booking_setup',args)
        const row = result.data?.[0]
        if (result.error || !row?.services?.length) throw new Error()
        const timezone = row.timezone ?? 'America/Santiago'
        dateBounds(timezone,row.booking_horizon_days)
        if (current) setSetup({...row,timezone})
      } catch { if (current) setFailed(true) }
    })()
    return () => { current = false }
  },[country,slug,retry,contact])
  if (contact) return <>{contact}</>
  if (!setup) return <section id="reservar" className="booking-card">
    {failed ? <><p role="alert">No pudimos cargar la agenda. Puedes contactar al profesional o volver a intentarlo.</p>
      <button onClick={()=>reload(n=>n+1)}>Reintentar</button></> : <p role="status">Cargando agenda…</p>}
  </section>
  return <Reservation setup={setup} country={country} slug={slug}/>
}

function Reservation({setup,country,slug}:{setup:Setup;country:string;slug:string}) {
  const [service,setService] = useState(setup.services[0].id)
  const [date,setDate] = useState('')
  const [slots,setSlots] = useState<Slot[]>([])
  const [slot,setSlot] = useState<Slot|null>(null)
  const [step,setStep] = useState<'choose'|'details'|'done'>('choose')
  const [busy,setBusy] = useState(false)
  const [loading,setLoading] = useState(false)
  const [revision,refresh] = useState(0)
  const [error,setError] = useState('')
  const [form,setForm] = useState({name:'',email:'',phone:''})
  const {today,max} = dateBounds(setup.timezone,setup.booking_horizon_days)
  const valid = !!service && date >= today && date <= max
  function resetSelection() {
    setSlots([])
    setSlot(null)
    setError('')
    setLoading(true)
  }
  useEffect(() => {
    if (!valid) { setLoading(false); return }
    let current = true
    void (async () => {
      try {
        const result = await supabase.rpc('get_partner_available_slots',{
          p_country_code:country,p_slug:slug,p_service_id:service,p_date:date
        })
        if (result.error) throw result.error
        if (current) setSlots(result.data || [])
      } catch { if (current) setError('No pudimos consultar los horarios.') }
      finally { if (current) setLoading(false) }
    })()
    return () => { current = false }
  },[country,slug,service,date,revision,valid])

  async function confirm(e:FormEvent) {
    e.preventDefault()
    if (!slot || busy || loading || !valid) return
    setBusy(true)
    setError('')
    try {
      const result = await supabase.rpc('book_partner_slot',{
        p_country_code:country,p_slug:slug,p_service_id:service,p_starts_at:slot.starts_at,
        p_name:form.name,p_email:form.email,p_phone:form.phone||null
      })
      if (!result.error) setStep('done')
      else if (result.error.message.includes('SLOT_UNAVAILABLE')) {
        resetSelection()
        setError('Esta hora acaba de dejar de estar disponible. Selecciona otro horario.')
        setStep('choose')
        refresh(n=>n+1)
      } else setError('No pudimos confirmar la reserva. Revisa tus datos.')
    } catch { setError('No pudimos verificar la reserva. Consulta con el profesional.') }
    finally { setBusy(false) }
  }
if(step==='done')return <section className="booking-card booking-success">
    <Check/>
    <h2>Tu hora quedó reservada</h2>
    <span>Zona horaria: {setup.timezone}</span>
    <strong>{new Date(slot!.starts_at).toLocaleString('es-CL',{timeZone:setup.timezone,weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})}</strong>
    <p>{setup.services.find(s=>s.id===service)?.name}</p>
    </section>;return <section className="booking-card" id="reservar">
    <span className="eyebrow">AGENDA</span>
    <h2>Reserva una hora</h2>
    <span className="eyebrow">Zona horaria: {setup.timezone}</span>{error&&<p className="booking-error" role="alert">{error}</p>}{step==='choose'?<>
    <label>Servicio<select value={service} onChange={e=>{resetSelection();setService(e.target.value)}}>{setup.services.map(s=>
    <option key={s.id} value={s.id}>{s.name}</option>)}</select>
    </label>
    <label>Fecha<input type="date" min={today} max={max} value={date} onChange={e=>{resetSelection();setDate(e.target.value)}}/>
    </label>{valid&&<div className="slots">{slots.map(s=>
    <button key={s.starts_at} className={slot?.starts_at===s.starts_at?'selected':''} onClick={()=>{setSlot(s);setError('')}}>{new Date(s.starts_at).toLocaleTimeString('es-CL',{timeZone:setup.timezone,hour:'2-digit',minute:'2-digit'})}</button>)}{loading&&<p role="status">Consultando horarios…</p>}{!loading&&!error&&!slots.length&&<p>No hay horarios disponibles para este día.</p>}</div>}<button className="primary" disabled={!slot || !valid || loading} onClick={()=>setStep('details')}>
    <CalendarDays/> Continuar</button>
    </>:<form onSubmit={confirm}>
    <label>Nombre<input required maxLength={100} autoComplete="name" value={form.name} onChange={e=>setForm(x=>({...x,name:e.target.value}))}/>
    </label>
    <label>Email<input required type="email" maxLength={254} autoComplete="email" value={form.email} onChange={e=>setForm(x=>({...x,email:e.target.value}))}/>
    </label>
    <label>Teléfono (opcional)<input maxLength={40} autoComplete="tel" value={form.phone} onChange={e=>setForm(x=>({...x,phone:e.target.value}))}/>
    </label>
    <button className="primary" disabled={busy}>{busy?'Confirmando…':'Confirmar reserva'}</button>
    <button type="button" disabled={busy} onClick={()=>{setError('');setStep('choose')}}>Volver</button>
    </form>}</section>}
