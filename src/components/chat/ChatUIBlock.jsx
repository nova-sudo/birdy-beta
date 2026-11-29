"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Check, CheckCircle2 } from "lucide-react"
import Image from "next/image"

/**
 * ChatUIBlock — inline interactive form fields inside chat bubbles.
 *
 * Every form waits for its Confirm button, radio-only ones too: a choice can
 * cost credits or start an action (a paid call analysis), so one stray click
 * must never answer for the owner. Confirm stays off until a choice is made.
 *
 * Once sent (`disabled`, or `state` "answered") the form reads "Answered" and has
 * no Confirm left to press; `state` "closed" means a later message moved the chat
 * on without it. See formState() in lib/chat-markers.
 */
export default function ChatUIBlock({ fields = [], onSubmit, disabled = false, state = null }) {
  const [values, setValues] = useState(() => {
    const init = {}
    for (const f of fields) {
      if (f.defaultValue !== undefined) init[f.id] = f.defaultValue
      else if (f.type === "checkboxes") init[f.id] = []
      else init[f.id] = ""
    }
    return init
  })

  const setValue = (id, val) => setValues(prev => ({ ...prev, [id]: val }))

  const toggleCheckbox = (id, optionValue) => {
    setValues(prev => {
      const arr = prev[id] || []
      return {
        ...prev,
        [id]: arr.includes(optionValue) ? arr.filter(v => v !== optionValue) : [...arr, optionValue],
      }
    })
  }

  // A radio question has no answer until one is picked.
  const unanswered = fields.some(f => f.type === "radio" && !values[f.id])

  const handleRadioSelect = (id, val) => setValue(id, val)

  // Pressed once, the form is done even before the parent's "submitted" list catches up.
  const [sent, setSent] = useState(false)
  const done = disabled || sent || state === "answered"

  const handleSubmit = () => {
    if (done || state === "closed" || unanswered) return
    setSent(true)
    onSubmit?.(values)
  }

  if (done) {
    return (
      <div className="flex items-center gap-1.5 mt-2 text-xs font-semibold text-pd-success">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>Answered</span>
      </div>
    )
  }

  if (state === "closed") {
    return (
      <div className="flex items-center gap-1.5 mt-2 text-xs font-semibold text-pd-muted">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>Closed · the chat moved on</span>
      </div>
    )
  }

  return (
    <div className="mt-3 -mx-1 space-y-3">
      {fields.map(field => (
        <div key={field.id} className="space-y-2">
          {field.label && (
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider px-1">
              {field.label}
            </p>
          )}

          {/* Radio — full-width choice cards */}
          {field.type === "radio" && (
            <div className="space-y-1.5">
              {(field.options || []).map(opt => {
                const selected = values[field.id] === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleRadioSelect(field.id, opt.value)}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-full border text-left text-sm transition-[background-color,border-color,transform] duration-200 active:scale-[.98] ${
                      selected
                        ? "bg-pd-primary border-pd-primary text-white shadow-pd-segment"
                        : "bg-pd-surface border-pd-border text-pd-ink hover:border-pd-primary hover:bg-pd-primary-tint/50"
                    }`}
                  >
                    <div className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                      selected ? "border-white bg-white/30" : "border-gray-300"
                    }`}>
                      {selected && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </div>
                    <span className="font-medium">{opt.label}</span>
                  </button>
                )
              })}
            </div>
          )}

          {/* Checkboxes — pill chips */}
          {field.type === "checkboxes" && (
            <div className="flex flex-wrap gap-2">
              {(field.options || []).map(opt => {
                const checked = (values[field.id] || []).includes(opt.value)
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleCheckbox(field.id, opt.value)}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-sm font-semibold transition-[background-color,border-color,transform] duration-200 active:scale-[.97] ${
                      checked
                        ? "bg-pd-primary border-pd-primary text-white"
                        : "bg-pd-surface border-pd-border text-pd-ink hover:border-pd-primary hover:bg-pd-primary-tint/50"
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" />}
                    {opt.label}
                  </button>
                )
              })}
            </div>
          )}

          {/* Text input */}
          {field.type === "text" && (
            <Input
              className="h-9 text-sm"
              placeholder={field.placeholder || ""}
              value={values[field.id] || ""}
              onChange={e => setValue(field.id, e.target.value)}
            />
          )}

          {/* Number input */}
          {field.type === "number" && (
            <Input
              type="number"
              className="h-9 text-sm"
              min={field.min}
              max={field.max}
              step={field.step || "any"}
              placeholder={field.placeholder || "0"}
              value={values[field.id] ?? ""}
              onChange={e => setValue(field.id, e.target.value)}
            />
          )}

          {/* Select */}
          {field.type === "select" && (
            <Select value={values[field.id] || ""} onValueChange={v => setValue(field.id, v)}>
              <SelectTrigger className="h-9 w-full text-sm">
                <SelectValue placeholder={field.placeholder || "Select..."}>
                  {(() => {
                    const opt = (field.options || []).flatMap(o => o.options || [o]).find(o => o.value === values[field.id])
                    if (!opt) return field.placeholder || "Select..."
                    return (
                      <span className="flex items-center gap-2">
                        {opt.icon && <Image src={opt.icon} alt="" width={14} height={14} className="opacity-70" />}
                        {opt.label}
                      </span>
                    )
                  })()}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-white max-h-[240px]">
                {(field.options || []).map((optOrGroup, i) => {
                  if (optOrGroup.group) {
                    return (
                      <div key={i}>
                        <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{optOrGroup.group}</div>
                        {optOrGroup.options.map(opt => (
                          <SelectItem key={opt.value} value={opt.value}>
                            <span className="flex items-center gap-2">
                              {opt.icon && <Image src={opt.icon} alt="" width={14} height={14} className="opacity-70" />}
                              {opt.label}
                            </span>
                          </SelectItem>
                        ))}
                      </div>
                    )
                  }
                  return (
                    <SelectItem key={optOrGroup.value} value={optOrGroup.value}>
                      <span className="flex items-center gap-2">
                        {optOrGroup.icon && <Image src={optOrGroup.icon} alt="" width={14} height={14} className="opacity-70" />}
                        {optOrGroup.label}
                      </span>
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          )}
        </div>
      ))}

      {/* Every form is sent with its Confirm button, never by a click on a choice. */}
      <div className="flex justify-end pt-1">
        <Button
          onClick={handleSubmit}
          disabled={unanswered}
          size="sm"
          className="h-8 px-4 text-xs gap-1.5"
        >
          <Check className="h-3.5 w-3.5" />
          Confirm
        </Button>
      </div>
    </div>
  )
}
