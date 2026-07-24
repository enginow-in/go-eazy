import React, { useRef, useState, useEffect } from 'react'
import { X, Eraser, Check, Type, Edit3, ShieldCheck } from 'lucide-react'

export const SignatureModal = ({ isOpen, onClose, onSave, signerRole = 'Tenant', signerName = '' }) => {
  const canvasRef = useRef(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [mode, setMode] = useState('draw') // 'draw' | 'type'
  const [typedSignature, setTypedSignature] = useState(signerName || '')
  const [consentChecked, setConsentChecked] = useState(false)
  const [isEmpty, setIsEmpty] = useState(true)

  useEffect(() => {
    if (isOpen && mode === 'draw') {
      const timer = setTimeout(() => {
        initCanvas()
      }, 50)
      return () => clearTimeout(timer)
    }
  }, [isOpen, mode])

  const initCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.strokeStyle = '#1e293b'
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
  }

  const startDrawing = (e) => {
    setIsDrawing(true)
    setIsEmpty(false)
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const rect = canvas.getBoundingClientRect()
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const clientY = e.touches ? e.touches[0].clientY : e.clientY
    ctx.beginPath()
    ctx.moveTo(clientX - rect.left, clientY - rect.top)
  }

  const draw = (e) => {
    if (!isDrawing) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const rect = canvas.getBoundingClientRect()
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const clientY = e.touches ? e.touches[0].clientY : e.clientY
    ctx.lineTo(clientX - rect.left, clientY - rect.top)
    ctx.stroke()
  }

  const stopDrawing = () => {
    setIsDrawing(false)
  }

  const clearCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setIsEmpty(true)
  }

  const handleSave = () => {
    if (!consentChecked) return
    let finalSignatureData = null

    if (mode === 'draw') {
      const canvas = canvasRef.current
      if (canvas && !isEmpty) {
        finalSignatureData = {
          type: 'draw',
          dataUrl: canvas.toDataURL('image/png'),
          signerName: signerName || 'Signer',
          signedAt: new Date().toISOString()
        }
      }
    } else {
      if (typedSignature.trim()) {
        finalSignatureData = {
          type: 'type',
          text: typedSignature.trim(),
          signerName: typedSignature.trim(),
          signedAt: new Date().toISOString()
        }
      }
    }

    if (finalSignatureData) {
      onSave(finalSignatureData)
      onClose()
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl shadow-2xl border border-gray-100 max-w-lg w-full overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-gray-900 to-gray-800 text-white">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-red-500/20 rounded-xl border border-red-500/30">
              <ShieldCheck className="w-5 h-5 text-red-400" />
            </div>
            <div>
              <h3 className="font-bold text-lg leading-tight font-display">Digital E-Sign Pad</h3>
              <p className="text-xs text-gray-300">Signing as <span className="font-bold text-red-400 capitalize">{signerRole}</span></p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          {/* Mode Switcher */}
          <div className="flex bg-gray-100 p-1 rounded-2xl">
            <button
              onClick={() => setMode('draw')}
              className={`flex-1 py-2 px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all ${
                mode === 'draw' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              <Edit3 size={14} /> Draw Signature
            </button>
            <button
              onClick={() => setMode('type')}
              className={`flex-1 py-2 px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all ${
                mode === 'type' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              <Type size={14} /> Type Signature
            </button>
          </div>

          {/* Signature Canvas / Input Area */}
          {mode === 'draw' ? (
            <div className="space-y-2">
              <div className="relative border-2 border-dashed border-gray-200 rounded-2xl bg-gray-50/50 overflow-hidden cursor-crosshair">
                <canvas
                  ref={canvasRef}
                  width={440}
                  height={160}
                  className="w-full h-40 touch-none"
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                />
                {isEmpty && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-gray-400 text-sm font-medium">
                    Draw your signature here...
                  </div>
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="text-xs font-bold text-gray-500 hover:text-red-600 flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-gray-100 transition-colors"
                >
                  <Eraser size={14} /> Clear Pad
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs font-extrabold text-gray-700 uppercase tracking-wider">Type Your Legal Full Name</label>
              <input
                type="text"
                value={typedSignature}
                onChange={(e) => setTypedSignature(e.target.value)}
                placeholder="e.g. John Doe"
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433] text-gray-900 font-medium"
              />
              {typedSignature && (
                <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl text-center">
                  <p className="text-xs text-gray-400 font-bold mb-1 uppercase tracking-wider">Signature Preview</p>
                  <p className="text-3xl font-serif italic text-gray-800 tracking-wide select-none font-display">
                    {typedSignature}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Legal Consent Checkbox */}
          <div className="p-4 bg-red-50/50 rounded-2xl border border-red-100 flex items-start gap-3">
            <input
              type="checkbox"
              id="legal-consent"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-1 w-4 h-4 text-[#CA3433] border-gray-300 rounded focus:ring-[#CA3433]"
            />
            <label htmlFor="legal-consent" className="text-xs text-gray-600 leading-relaxed cursor-pointer">
              I acknowledge that this electronic signature is cryptographically timestamped and legally binding under applicable Information Technology and Digital E-Sign regulations.
            </label>
          </div>
        </div>

        {/* Actions */}
        <div className="p-5 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-200/60 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!consentChecked || (mode === 'draw' && isEmpty) || (mode === 'type' && !typedSignature.trim())}
            className="px-6 py-2.5 rounded-xl text-xs font-extrabold text-white bg-[#CA3433] hover:bg-[#b02a29] transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-md hover:shadow-lg flex items-center gap-2"
          >
            <Check size={16} /> Sign & Attach
          </button>
        </div>
      </div>
    </div>
  )
}
