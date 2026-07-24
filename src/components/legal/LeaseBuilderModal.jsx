import React, { useState, useEffect } from 'react'
import { X, FileText, Calendar, DollarSign, User, ShieldCheck, Plus, Trash2 } from 'lucide-react'
import { useNotifications } from '../../hooks/useNotifications'

export const LeaseBuilderModal = ({ isOpen, onClose, property = null, currentUser = null, onCreated = null }) => {
  const { sendNotification } = useNotifications()
  const [formData, setFormData] = useState({
    propertyTitle: '',
    propertyAddress: '',
    landlordName: '',
    landlordEmail: '',
    tenantName: '',
    tenantEmail: '',
    monthlyRent: '',
    securityDeposit: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    noticePeriod: '1 Month',
    specialRules: [
      'No structural modifications allowed without written landlord consent.',
      'Subletting of the premises is strictly prohibited.',
      'Rent must be remitted by the 5th calendar day of each month.'
    ]
  })

  const [newRule, setNewRule] = useState('')

  useEffect(() => {
    if (property) {
      setFormData(prev => ({
        ...prev,
        propertyTitle: property.title || 'Residential Premises',
        propertyAddress: property.address || property.location || property.city || '123 Main Street',
        monthlyRent: property.price ? String(property.price) : '25000',
        securityDeposit: property.price ? String(property.price * 2) : '50000',
        landlordName: currentUser?.user_metadata?.full_name || currentUser?.email || 'Landlord',
        landlordEmail: currentUser?.email || 'landlord@example.com'
      }))
    }
  }, [property, currentUser])

  const handleAddRule = () => {
    if (newRule.trim()) {
      setFormData(prev => ({
        ...prev,
        specialRules: [...prev.specialRules, newRule.trim()]
      }))
      setNewRule('')
    }
  }

  const handleRemoveRule = (index) => {
    setFormData(prev => ({
      ...prev,
      specialRules: prev.specialRules.filter((_, i) => i !== index)
    }))
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const agreementId = 'lease-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5)
    
    const newAgreement = {
      id: agreementId,
      propertyId: property?.id || 'prop-1',
      ...formData,
      status: 'pending_signatures', // 'draft' | 'pending_signatures' | 'fully_signed'
      landlordSignature: null,
      tenantSignature: null,
      createdAt: new Date().toISOString()
    }

    // Save to localStorage
    const existing = JSON.parse(localStorage.getItem('goeazy_agreements') || '[]')
    localStorage.setItem('goeazy_agreements', JSON.stringify([newAgreement, ...existing]))

    // Dispatch real-time notification
    if (currentUser) {
      sendNotification({
        userId: currentUser.id,
        title: 'Lease Agreement Drafted',
        message: `SmartLease generated for ${formData.propertyTitle}. Ready for signatures.`,
        type: 'success',
        link: `/agreements/${agreementId}`
      })
    }

    if (onCreated) {
      onCreated(newAgreement)
    }

    onClose()
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl shadow-2xl border border-gray-100 max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-gray-900 to-gray-800 text-white">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-red-500/20 rounded-2xl border border-red-500/30">
              <FileText className="w-6 h-6 text-red-400" />
            </div>
            <div>
              <h3 className="font-extrabold text-xl leading-tight font-display">GoEazy SmartLease™ Builder</h3>
              <p className="text-xs text-gray-300">Draft a legally-structured digital tenancy contract</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto customize-scrollbar">
          {/* Property Section */}
          <div className="bg-gray-50/80 border border-gray-100 rounded-2xl p-4 space-y-4">
            <h4 className="text-xs font-black text-gray-700 uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck size={16} className="text-[#CA3433]" /> Property & Parties Details
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Property Title</label>
                <input
                  type="text"
                  required
                  value={formData.propertyTitle}
                  onChange={(e) => setFormData({ ...formData, propertyTitle: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Full Property Address</label>
                <input
                  type="text"
                  required
                  value={formData.propertyAddress}
                  onChange={(e) => setFormData({ ...formData, propertyAddress: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Landlord Name</label>
                <input
                  type="text"
                  required
                  value={formData.landlordName}
                  onChange={(e) => setFormData({ ...formData, landlordName: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Tenant Name</label>
                <input
                  type="text"
                  required
                  value={formData.tenantName}
                  onChange={(e) => setFormData({ ...formData, tenantName: e.target.value })}
                  placeholder="e.g. Jane Doe"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
                />
              </div>
            </div>
          </div>

          {/* Financials & Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">Monthly Rent (₹)</label>
              <div className="relative">
                <DollarSign size={16} className="absolute left-3 top-3 text-gray-400" />
                <input
                  type="number"
                  required
                  value={formData.monthlyRent}
                  onChange={(e) => setFormData({ ...formData, monthlyRent: e.target.value })}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">Security Deposit (₹)</label>
              <div className="relative">
                <DollarSign size={16} className="absolute left-3 top-3 text-gray-400" />
                <input
                  type="number"
                  required
                  value={formData.securityDeposit}
                  onChange={(e) => setFormData({ ...formData, securityDeposit: e.target.value })}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">Lease Start Date</label>
              <input
                type="date"
                required
                value={formData.startDate}
                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">Lease End Date</label>
              <input
                type="date"
                required
                value={formData.endDate}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
              />
            </div>
          </div>

          {/* Notice Period */}
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Required Notice Period</label>
            <select
              value={formData.noticePeriod}
              onChange={(e) => setFormData({ ...formData, noticePeriod: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
            >
              <option value="1 Month">1 Month Notice</option>
              <option value="2 Months">2 Months Notice</option>
              <option value="3 Months">3 Months Notice</option>
            </select>
          </div>

          {/* Special Rules */}
          <div className="space-y-3">
            <label className="block text-xs font-extrabold text-gray-700 uppercase tracking-wider">Custom Tenancy Clauses & Rules</label>
            <div className="space-y-2">
              {formData.specialRules.map((rule, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 bg-gray-50 border border-gray-200/60 rounded-xl text-xs text-gray-700 font-medium">
                  <span>{idx + 1}. {rule}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveRule(idx)}
                    className="text-gray-400 hover:text-red-500 transition-colors p-1"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newRule}
                onChange={(e) => setNewRule(e.target.value)}
                placeholder="Add custom clause (e.g. Pets allowed with deposit)"
                className="flex-1 px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-[#CA3433]/20 focus:border-[#CA3433]"
              />
              <button
                type="button"
                onClick={handleAddRule}
                className="px-4 py-2 bg-gray-900 text-white rounded-xl text-xs font-extrabold hover:bg-black transition-colors flex items-center gap-1"
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </div>

          {/* Footer Submit */}
          <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl text-xs font-extrabold text-white bg-[#CA3433] hover:bg-[#b02a29] transition-all shadow-md hover:shadow-lg flex items-center gap-2"
            >
              <FileText size={16} /> Generate SmartLease™ Contract
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
