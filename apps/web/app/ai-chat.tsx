import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { MessageCircle, Send, Settings2, Sparkles, X } from 'lucide-react'
import { Button } from '@cumbre/ui'
import { api, useData } from './shared'

type Msg = { role: 'user' | 'assistant'; content: string }
type AiStatus = { configured: boolean; provider: 'groq' | 'gemini' | 'ollama' | null; model: string | null }

const quickPrompts = [
  'Resume mi entrenamiento reciente',
  '¿Rindo mejor con 7h o 9h de sueño?',
  '¿Cómo está mi fatiga (CTL/ATL/TSB)?',
]

function inlineFormat(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>
    return part
  })
}

export function FormattedMessage({ content }: { content: string }) {
  const lines = content.split('\n')
  const blocks: React.ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim().startsWith('|') && i + 1 < lines.length && /^\s*\|[-:\s|]+\|\s*$/.test(lines[i + 1])) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim())
      const headers = parseRow(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]))
        i++
      }
      blocks.push(
        <div className="ai-table-wrap" key={blocks.length}>
          <table className="ai-table">
            <thead>
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx}>{inlineFormat(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, rIdx) => (
                <tr key={rIdx}>
                  {r.map((c, cIdx) => (
                    <td key={cIdx}>{inlineFormat(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && (/^\s*[-*]\s+/.test(lines[i]) || /^\s*\d+\.\s+/.test(lines[i]))) {
        items.push(lines[i].replace(/^\s*(?:[-*]|\d+\.)\s+/, ''))
        i++
      }
      blocks.push(
        <ul className="ai-list" key={blocks.length}>
          {items.map((it, idx) => (
            <li key={idx}>{inlineFormat(it)}</li>
          ))}
        </ul>,
      )
      continue
    }
    if (/^#{1,3}\s+/.test(line)) {
      blocks.push(
        <h4 className="ai-h" key={blocks.length}>
          {inlineFormat(line.replace(/^#{1,3}\s+/, ''))}
        </h4>,
      )
      i++
      continue
    }
    if (!line.trim()) {
      i++
      continue
    }
    blocks.push(
      <p className="ai-p" key={blocks.length}>
        {inlineFormat(line)}
      </p>,
    )
    i++
  }
  return <div className="ai-formatted">{blocks}</div>
}

export function AiChat() {
  const [open, setOpen] = useState(false)
  const [configOpen, setConfigOpen] = useState(false)
  const [aiProvider, setAiProvider] = useState<'groq' | 'gemini' | 'ollama'>('groq')
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Msg[]>([])
  const cache = useQueryClient()
  const { data: status } = useData<AiStatus>('ai/status')

  const saveConfig = useMutation({
    mutationFn: (f: FormData) =>
      api('ai/config', 'PATCH', {
        provider: aiProvider,
        model: String(f.get('model') || '').trim() || undefined,
        apiKey: String(f.get('apiKey') || '').trim() || undefined,
        consent: f.has('consent'),
      }),
    onSuccess: async () => {
      setConfigOpen(false)
      await cache.invalidateQueries({ queryKey: ['ai/status'] })
    },
  })

  const send = useMutation({
    mutationFn: async (text: string) => {
      const next: Msg[] = [...messages, { role: 'user', content: text }]
      setMessages(next)
      const res = await api<{ text: string }>('ai/chat', 'POST', {
        message: text,
        history: messages.slice(-6),
      })
      return res.text
    },
    onSuccess: (reply) => {
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }])
    },
  })

  const submit = (text: string) => {
    const clean = text.trim()
    if (!clean || send.isPending) return
    setInput('')
    send.mutate(clean)
  }

  return (
    <>
      {open && (
        <section className="glass ai-chat" aria-label="Chat Entrenador IA">
          <div className="between ai-chat-head">
            <div className="flex items-center gap-2">
              <Sparkles size={17} color="#78e7fa" />
              <strong>Entrenador IA</strong>
              {status?.configured && <span className="badge">{status.provider}</span>}
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Configurar modelo IA"
                onClick={() => setConfigOpen((v) => !v)}
              >
                <Settings2 size={16} />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Cerrar chat" onClick={() => setOpen(false)}>
                <X size={17} />
              </Button>
            </div>
          </div>

          {configOpen || !status?.configured ? (
            <form
              className="ai-chat-config"
              onSubmit={(e) => {
                e.preventDefault()
                saveConfig.mutate(new FormData(e.currentTarget))
              }}
            >
              <small>Elige un modelo gratuito para analizar tus entrenamientos y sueño:</small>
              <label>
                Proveedor
                <select
                  value={aiProvider}
                  onChange={(e) => setAiProvider(e.target.value as 'groq' | 'gemini' | 'ollama')}
                >
                  <option value="groq">Groq (Gratis · Llama 3.3 70B)</option>
                  <option value="gemini">Google Gemini (Gratis · Flash)</option>
                  <option value="ollama">Ollama (100% Local y Gratis)</option>
                </select>
              </label>
              {aiProvider !== 'ollama' && (
                <>
                  <a
                    className="key-help"
                    href={aiProvider === 'groq' ? 'https://console.groq.com/keys' : 'https://aistudio.google.com/apikey'}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {aiProvider === 'groq'
                      ? 'Obtener API Key gratuita en Groq →'
                      : 'Obtener API Key gratuita en Google AI Studio →'}
                  </a>
                  <label>
                    API Key
                    <input name="apiKey" type="password" minLength={6} maxLength={512} required placeholder="Pega tu clave gratuita" />
                  </label>
                </>
              )}
              <label>
                <input type="checkbox" name="consent" required /> Acepto enviar mis métricas al preguntar
              </label>
              <Button disabled={saveConfig.isPending}>Guardar y empezar</Button>
              {saveConfig.error && <p role="alert">{saveConfig.error.message}</p>}
            </form>
          ) : (
            <>
              <div className="ai-chat-body">
                {messages.length === 0 && (
                  <div className="ai-chat-empty">
                    <small>Pregúntame sobre tu carga, sueño, HRV o sesiones recientes:</small>
                    <div className="ai-chips">
                      {quickPrompts.map((q) => (
                        <button key={q} type="button" onClick={() => submit(q)}>
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {messages.map((m, i) => (
                  <div key={i} className={'ai-msg ' + m.role}>
                    {m.role === 'assistant' ? <FormattedMessage content={m.content} /> : m.content}
                  </div>
                ))}
                {send.isPending && <div className="ai-msg assistant">Analizando tus datos…</div>}
                {send.error && (
                  <p className="text-xs text-rose-300" role="alert">
                    {send.error.message}
                  </p>
                )}
              </div>
              <form
                className="ai-chat-input"
                onSubmit={(e) => {
                  e.preventDefault()
                  submit(input)
                }}
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Pregunta sobre tus datos…"
                  maxLength={400}
                />
                <Button size="icon" aria-label="Enviar" disabled={send.isPending || !input.trim()}>
                  <Send size={16} />
                </Button>
              </form>
            </>
          )}
        </section>
      )}

      <button
        type="button"
        className="ai-fab"
        aria-label={open ? 'Cerrar chat IA' : 'Abrir chat IA'}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={22} /> : <MessageCircle size={22} />}
      </button>
    </>
  )
}
