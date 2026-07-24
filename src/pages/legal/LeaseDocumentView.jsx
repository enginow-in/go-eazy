import React, { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { Printer, ShieldCheck, CheckCircle2, ArrowLeft, PenTool, Download, Calendar, User, Building, FileCheck } from 'lucide-react'
import { SignatureModal } from '../../components/legal/SignatureModal'
import { useAuth } from '../../hooks/useAuth'
import { useNotifications } from '../../hooks/useNotifications'

export const LeaseDocumentView = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { sendNotification } = useNotifications()

  const [agreement, setAgreement] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showSignModal, setShowSignModal] = useState(false)
  const [signingRole, setSigningRole] = useState('Tenant') // 'Landlord' | 'Tenant'

  useEffect(() => {
    loadAgreement()
  }, [id])

  const loadAgreement = () => {
    setLoading(true)
    const stored = JSON.parse(localStorage.getItem('goeazy_agreements') || '[]')
    let found = stored.find(a => a.id === id)

    // Fallback mock agreement if viewing a test id directly
    if (!found && (id?.startsWith('lease-') || id === 'demo')) {
      found = {
        id: id || 'lease-demo',
        propertyTitle: 'Luxury Skyline Apartment 30B',
        propertyAddress: 'Bandr-Kurla Complex, Mumbai, Maharashtra 400051',
        landlordName: 'Ramesh Sharma',
        landlordEmail: 'landlord@goeazy.com',
        tenantName: user?.user_metadata?.full_name || user?.email || 'Piyush Verma',
        tenantEmail: user?.email || 'tenant@goeazy.com',
        monthlyRent: '45000',
        securityDeposit: '90000',
        startDate: '2026-08-01',
        endDate: '2027-07-31',
        noticePeriod: '1 Month',
        specialRules: [
          'No structural modifications allowed without written landlord consent.',
          'Subletting of the premises is strictly prohibited.',
          'Rent must be remitted by the 5th calendar day of each month.',
          'Tenant is responsible for internal minor routine maintenance.'
        ],
        status: 'pending_signatures',
        landlordSignature: {
          type: 'type',
          text: 'Ramesh Sharma',
          signerName: 'Ramesh Sharma',
          signedAt: '2026-07-24T10:00:00.000Z'
        },
        tenantSignature: null,
        createdAt: new Date().toISOString()
      }
    }

    setAgreement(found)
    setLoading(false)
  }

  const handlePrint = () => {
    window.print()
  }

  const handleOpenSign = (role) => {
    setSigningRole(role)
    setShowSignModal(true)
  }

  const handleSaveSignature = (signatureObj) => {
    if (!agreement) return

    const updated = {
      ...agreement,
      [signingRole === 'Landlord' ? 'landlordSignature' : 'tenantSignature']: signatureObj
    }

    if (updated.landlordSignature && updated.tenantSignature) {
      updated.status = 'fully_signed'
    }

    setAgreement(updated)

    // Update localStorage
    const stored = JSON.parse(localStorage.getItem('goeazy_agreements') || '[]')
    const index = stored.findIndex(a => a.id === agreement.id)
    if (index !== -1) {
      stored[index] = updated
    } else {
      stored.unshift(updated)
    }
    localStorage.setItem('goeazy_agreements', JSON.stringify(stored))

    // Send notification
    if (user) {
      sendNotification({
        userId: user.id,
        title: 'SmartLease E-Signed',
        message: `${signingRole} signature executed on contract #${agreement.id.slice(-5)}.`,
        type: 'success',
        link: `/agreements/${agreement.id}`
      })
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="w-10 h-10 border-4 border-[#CA3433] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!agreement) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-4">
        <h2 className="text-xl font-bold text-gray-900 mb-2">Agreement Not Found</h2>
        <p className="text-sm text-gray-500 mb-6">The SmartLease contract link is invalid or expired.</p>
        <button onClick={() => navigate('/dashboard')} className="px-5 py-2.5 bg-[#CA3433] text-white rounded-xl font-bold text-xs">
          Return to Dashboard
        </button>
      </div>
    )
  }

  const isFullySigned = agreement.status === 'fully_signed' || (agreement.landlordSignature && agreement.tenantSignature)

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4 sm:px-6 lg:px-8">
      {/* Print Specific CSS */}
      <style>{`
        @media print {
          body { background: white !important; }
          .no-print { display: none !important; }
          .print-container { padding: 0 !important; margin: 0 !important; shadow: none !important; border: none !important; }
          .page-break { page-break-after: always; }
        }
      `}</style>

      {/* Top Action Bar (No Print) */}
      <div className="max-w-4xl mx-auto mb-6 flex items-center justify-between no-print">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-xs font-extrabold text-gray-600 hover:text-gray-900 bg-white px-4 py-2.5 rounded-xl border border-gray-200 shadow-sm transition-all"
        >
          <ArrowLeft size={16} /> Back to Dashboard
        </button>
        <div className="flex items-center gap-3">
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 text-xs font-extrabold text-white bg-gray-900 hover:bg-black px-5 py-2.5 rounded-xl shadow-md transition-all"
          >
            <Printer size={16} /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* Main Legal Document Sheet */}
      <div className="max-w-4xl mx-auto bg-white rounded-3xl border border-gray-200 shadow-xl p-8 sm:p-12 print-container font-serif text-gray-900">
        
        {/* Document Header */}
        <div className="border-b-2 border-gray-900 pb-6 mb-8 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2 no-print">
              <span className={`text-[11px] font-sans font-black uppercase px-3 py-1 rounded-full border ${
                isFullySigned ? 'bg-green-100 text-green-800 border-green-300' : 'bg-amber-100 text-amber-800 border-amber-300'
              }`}>
                {isFullySigned ? 'Officially Executed & Signed' : 'Pending Signature'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-sans tracking-tight text-gray-900">
              RESIDENTIAL TENANCY LEASE AGREEMENT
            </h1>
            <p className="text-xs font-sans text-gray-500 mt-1 uppercase tracking-wider">
              GoEazy SmartLease™ Contract ID: #{agreement.id}
            </p>
          </div>
          <div className="text-right font-sans text-xs text-gray-500">
            <p className="font-bold text-gray-800">Executed via GoEazy Hub</p>
            <p>Date: {new Date(agreement.createdAt).toLocaleDateString()}</p>
          </div>
        </div>

        {/* Preamble */}
        <div className="space-y-6 text-sm leading-relaxed">
          <p>
            This Residential Tenancy Agreement ("Agreement") is entered into on <strong>{new Date(agreement.createdAt).toLocaleDateString()}</strong> by and between the Landlord and Tenant specified below for the rental of the described premises.
          </p>

          {/* Parties Box */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 p-6 bg-gray-50 rounded-2xl border border-gray-200 font-sans my-6">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-[#CA3433] mb-2 flex items-center gap-1.5">
                <User size={14} /> Landlord (Lessor)
              </h3>
              <p className="font-bold text-gray-900 text-base">{agreement.landlordName}</p>
              <p className="text-xs text-gray-600 mt-1">{agreement.landlordEmail}</p>
            </div>
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-[#CA3433] mb-2 flex items-center gap-1.5">
                <User size={14} /> Tenant (Lessee)
              </h3>
              <p className="font-bold text-gray-900 text-base">{agreement.tenantName}</p>
              <p className="text-xs text-gray-600 mt-1">{agreement.tenantEmail}</p>
            </div>
          </div>

          {/* Premises & Financial Terms */}
          <div className="space-y-4">
            <h2 className="text-base font-bold font-sans uppercase border-b border-gray-300 pb-1 text-gray-800">
              1. Premises & Financial Terms
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 font-sans text-xs">
              <div className="p-4 bg-gray-50/50 rounded-xl border border-gray-100">
                <span className="text-gray-500 uppercase font-bold block mb-1">Property Premises</span>
                <span className="font-bold text-gray-900 text-sm block">{agreement.propertyTitle}</span>
                <span className="text-gray-600 block mt-0.5">{agreement.propertyAddress}</span>
              </div>
              <div className="p-4 bg-gray-50/50 rounded-xl border border-gray-100 space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-500 font-medium">Monthly Rent:</span>
                  <span className="font-bold text-gray-900">₹{Number(agreement.monthlyRent).toLocaleString('en-IN')} / month</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-medium">Security Deposit:</span>
                  <span className="font-bold text-gray-900">₹{Number(agreement.securityDeposit).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-medium">Tenure Duration:</span>
                  <span className="font-bold text-gray-900">{agreement.startDate} to {agreement.endDate}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-medium">Notice Period:</span>
                  <span className="font-bold text-gray-900">{agreement.noticePeriod}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Tenancy Rules & Obligations */}
          <div className="space-y-4 pt-4">
            <h2 className="text-base font-bold font-sans uppercase border-b border-gray-300 pb-1 text-gray-800">
              2. Special Clauses & Conditions
            </h2>
            <ol className="list-decimal list-inside space-y-2 text-xs text-gray-800 font-medium pl-2">
              {agreement.specialRules?.map((rule, idx) => (
                <li key={idx} className="leading-normal">{rule}</li>
              ))}
            </ol>
          </div>

          {/* Signatures Section */}
          <div className="pt-8 mt-12 border-t-2 border-gray-900">
            <h2 className="text-base font-bold font-sans uppercase mb-6 text-gray-800 flex items-center justify-between">
              <span>3. Electronic Signature & Consent Execution</span>
              <ShieldCheck size={20} className="text-[#CA3433] no-print" />
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 font-sans">
              
              {/* Landlord Signature Block */}
              <div className="border border-gray-200 rounded-2xl p-6 bg-gray-50/50 flex flex-col justify-between min-h-[180px]">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-black uppercase text-gray-500 tracking-wider">Landlord E-Signature</span>
                    {agreement.landlordSignature && (
                      <span className="text-[10px] bg-green-100 text-green-800 font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                        <CheckCircle2 size={12} /> Verified
                      </span>
                    )}
                  </div>
                  {agreement.landlordSignature ? (
                    <div className="py-2">
                      {agreement.landlordSignature.type === 'draw' ? (
                        <img src={agreement.landlordSignature.dataUrl} alt="Landlord Signature" className="h-14 object-contain max-w-full" />
                      ) : (
                        <p className="font-serif italic text-2xl text-gray-900 border-b border-gray-300 pb-1 inline-block">
                          {agreement.landlordSignature.text}
                        </p>
                      )}
                      <p className="text-[10px] text-gray-400 mt-2 font-mono">
                        Signed by: {agreement.landlordSignature.signerName} ({new Date(agreement.landlordSignature.signedAt).toLocaleString()})
                      </p>
                    </div>
                  ) : (
                    <div className="py-6 text-center">
                      <p className="text-xs text-gray-400 italic mb-3">Awaiting Landlord E-Signature</p>
                      <button
                        onClick={() => handleOpenSign('Landlord')}
                        className="no-print text-xs font-bold text-white bg-[#CA3433] hover:bg-[#b02a29] px-4 py-2 rounded-xl transition-all shadow-sm flex items-center gap-1.5 mx-auto"
                      >
                        <PenTool size={14} /> Sign as Landlord
                      </button>
                    </div>
                  )}
                </div>
                <div className="border-t border-gray-200 pt-2 mt-4 text-[11px] text-gray-500 font-bold">
                  {agreement.landlordName}
                </div>
              </div>

              {/* Tenant Signature Block */}
              <div className="border border-gray-200 rounded-2xl p-6 bg-gray-50/50 flex flex-col justify-between min-h-[180px]">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-black uppercase text-gray-500 tracking-wider">Tenant E-Signature</span>
                    {agreement.tenantSignature && (
                      <span className="text-[10px] bg-green-100 text-green-800 font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                        <CheckCircle2 size={12} /> Verified
                      </span>
                    )}
                  </div>
                  {agreement.tenantSignature ? (
                    <div className="py-2">
                      {agreement.tenantSignature.type === 'draw' ? (
                        <img src={agreement.tenantSignature.dataUrl} alt="Tenant Signature" className="h-14 object-contain max-w-full" />
                      ) : (
                        <p className="font-serif italic text-2xl text-gray-900 border-b border-gray-300 pb-1 inline-block">
                          {agreement.tenantSignature.text}
                        </p>
                      )}
                      <p className="text-[10px] text-gray-400 mt-2 font-mono">
                        Signed by: {agreement.tenantSignature.signerName} ({new Date(agreement.tenantSignature.signedAt).toLocaleString()})
                      </p>
                    </div>
                  ) : (
                    <div className="py-6 text-center">
                      <p className="text-xs text-gray-400 italic mb-3">Awaiting Tenant E-Signature</p>
                      <button
                        onClick={() => handleOpenSign('Tenant')}
                        className="no-print text-xs font-bold text-white bg-[#CA3433] hover:bg-[#b02a29] px-4 py-2 rounded-xl transition-all shadow-sm flex items-center gap-1.5 mx-auto"
                      >
                        <PenTool size={14} /> Sign as Tenant
                      </button>
                    </div>
                  )}
                </div>
                <div className="border-t border-gray-200 pt-2 mt-4 text-[11px] text-gray-500 font-bold">
                  {agreement.tenantName}
                </div>
              </div>

            </div>
          </div>

        </div>

      </div>

      {/* E-Sign Modal */}
      <SignatureModal
        isOpen={showSignModal}
        onClose={() => setShowSignModal(false)}
        onSave={handleSaveSignature}
        signerRole={signingRole}
        signerName={signingRole === 'Landlord' ? agreement.landlordName : agreement.tenantName}
      />
    </div>
  )
}
export default LeaseDocumentView
