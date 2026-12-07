"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Mail,
  RefreshCw,
  Save,
  Send,
  Trash2,
  Upload,
  Users,
} from "lucide-react"
import { toast } from "@/components/ui/use-toast"
import {
  deleteCertificateRecipient,
  downloadCertificate,
  getCertificateRecipients,
  getCertificateSettings,
  getCertificateTemplate,
  sendAllCertificates,
  sendCertificateEmail,
  updateCertificateSettings,
  uploadCertificateRecipients,
  uploadCertificateTemplate,
} from "@/app/certificate-service"

type CertificateTemplate = {
  id: number
  name: string
  blob_url: string
  file_name: string | null
  uploaded_at: string
}

type CertificateRecipient = {
  id: number
  full_name: string
  email: string
  certificate_number: string | null
  certificate_sent: boolean
  sent_at: string | null
  error_message: string | null
  created_at: string
}

type CertificateSettings = {
  email_subject: string
  email_message: string
}

const defaultSettings: CertificateSettings = {
  email_subject: "Your IfEHL Certificate of Participation",
  email_message: "",
}

function formatDate(value: string | null) {
  if (!value) return "—"
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

function base64ToBytes(base64: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export default function CertificatesPage() {
  const [template, setTemplate] = useState<CertificateTemplate | null>(null)
  const [recipients, setRecipients] = useState<CertificateRecipient[]>([])
  const [settings, setSettings] = useState<CertificateSettings>(defaultSettings)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const [templateFile, setTemplateFile] = useState<File | null>(null)
  const [isUploadingTemplate, setIsUploadingTemplate] = useState(false)

  const [recipientFile, setRecipientFile] = useState<File | null>(null)
  const [replaceExisting, setReplaceExisting] = useState(false)
  const [isUploadingRecipients, setIsUploadingRecipients] = useState(false)

  const [isSavingSettings, setIsSavingSettings] = useState(false)
  const [sendingAll, setSendingAll] = useState(false)
  const [busyRecipientId, setBusyRecipientId] = useState<number | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")

  async function loadData(showRefreshing = false) {
    if (showRefreshing) setIsRefreshing(true)
    try {
      const [templateData, recipientData, settingsData] = await Promise.all([
        getCertificateTemplate(),
        getCertificateRecipients(),
        getCertificateSettings(),
      ])
      setTemplate((templateData as CertificateTemplate | null) ?? null)
      setRecipients(recipientData)
      setSettings({
        email_subject: settingsData?.email_subject || defaultSettings.email_subject,
        email_message: settingsData?.email_message || "",
      })
    } catch (error) {
      console.error("Error loading certificate data:", error)
      toast({
        title: "Error",
        description: "Failed to load certificate data",
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const sentCount = useMemo(() => recipients.filter((recipient) => recipient.certificate_sent).length, [recipients])
  const pendingCount = recipients.length - sentCount

  const filteredRecipients = useMemo(() => {
    const query = searchQuery.toLowerCase()
    return recipients.filter((recipient) => {
      const matchesSearch =
        !query ||
        recipient.full_name.toLowerCase().includes(query) ||
        recipient.email.toLowerCase().includes(query) ||
        (recipient.certificate_number || "").toLowerCase().includes(query)
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "sent" && recipient.certificate_sent) ||
        (statusFilter === "pending" && !recipient.certificate_sent)
      return matchesSearch && matchesStatus
    })
  }, [recipients, searchQuery, statusFilter])

  async function handleTemplateUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!templateFile) {
      toast({ title: "Choose a PDF", description: "Select the certificate template first", variant: "destructive" })
      return
    }

    setIsUploadingTemplate(true)
    try {
      const formData = new FormData()
      formData.append("template", templateFile)
      const result = await uploadCertificateTemplate(formData)
      if (result.success) {
        toast({ title: "Template Uploaded", description: result.fileName || "Certificate template saved" })
        setTemplateFile(null)
        const input = document.getElementById("certificate-template") as HTMLInputElement | null
        if (input) input.value = ""
        await loadData()
      } else {
        toast({ title: "Upload Failed", description: result.message, variant: "destructive" })
      }
    } catch (error) {
      console.error("Template upload error:", error)
      toast({ title: "Upload Failed", description: "Could not upload the template", variant: "destructive" })
    } finally {
      setIsUploadingTemplate(false)
    }
  }

  async function handleRecipientUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!recipientFile) {
      toast({ title: "Choose a file", description: "Select a CSV or Excel participant list first", variant: "destructive" })
      return
    }

    if (
      replaceExisting &&
      !window.confirm("Replace all existing recipients? Certificates already marked as sent will be removed.")
    ) {
      return
    }

    setIsUploadingRecipients(true)
    try {
      const formData = new FormData()
      formData.append("recipients", recipientFile)
      formData.append("replaceExisting", replaceExisting ? "true" : "false")
      const result = await uploadCertificateRecipients(formData)
      if (result.success) {
        toast({ title: "Recipients Added", description: result.message })
        setRecipientFile(null)
        setReplaceExisting(false)
        const input = document.getElementById("certificate-recipients") as HTMLInputElement | null
        if (input) input.value = ""
        await loadData()
      } else {
        toast({
          title: "Upload Failed",
          description: result.message,
          variant: "destructive",
          duration: 20000,
        })
      }
    } catch (error) {
      console.error("Recipient upload error:", error)
      toast({
        title: "Upload Failed",
        description: error instanceof Error ? error.message : "Could not upload recipients",
        variant: "destructive",
        duration: 20000,
      })
    } finally {
      setIsUploadingRecipients(false)
    }
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSavingSettings(true)
    try {
      const result = await updateCertificateSettings(settings.email_subject, settings.email_message)
      if (result.success) {
        toast({ title: "Email Settings Saved", description: "Certificate email message updated" })
        await loadData()
      } else {
        toast({ title: "Save Failed", description: "Could not save email settings", variant: "destructive" })
      }
    } catch (error) {
      console.error("Settings save error:", error)
      toast({ title: "Save Failed", description: "Could not save email settings", variant: "destructive" })
    } finally {
      setIsSavingSettings(false)
    }
  }

  async function handleSendOne(recipient: CertificateRecipient) {
    setBusyRecipientId(recipient.id)
    try {
      const result = await sendCertificateEmail(recipient.id)
      toast({
        title: result.success ? "Certificate Sent" : "Send Failed",
        description: result.message,
        variant: result.success ? "default" : "destructive",
      })
      await loadData()
    } catch (error) {
      console.error("Send certificate error:", error)
      toast({ title: "Send Failed", description: "Could not send certificate", variant: "destructive" })
    } finally {
      setBusyRecipientId(null)
    }
  }

  async function handleSendAll() {
    if (pendingCount === 0) return
    if (!window.confirm(`Send certificates to ${pendingCount} pending recipient${pendingCount === 1 ? "" : "s"}?`)) {
      return
    }

    setSendingAll(true)
    try {
      const result = await sendAllCertificates()
      toast({
        title: result.success ? "Bulk Send Complete" : "Bulk Send Failed",
        description: result.message || "Could not send certificates",
        variant: result.success && result.failed === 0 ? "default" : "destructive",
      })
      await loadData()
    } catch (error) {
      console.error("Bulk send error:", error)
      toast({ title: "Bulk Send Failed", description: "Could not send certificates", variant: "destructive" })
    } finally {
      setSendingAll(false)
    }
  }

  async function handleDelete(recipient: CertificateRecipient) {
    if (!window.confirm(`Remove ${recipient.full_name} from the certificate list?`)) return
    setBusyRecipientId(recipient.id)
    try {
      const result = await deleteCertificateRecipient(recipient.id)
      if (result.success) {
        toast({ title: "Recipient Removed", description: recipient.full_name })
      } else {
        toast({ title: "Remove Failed", description: "Could not remove recipient", variant: "destructive" })
      }
      await loadData()
    } catch (error) {
      console.error("Delete recipient error:", error)
      toast({ title: "Remove Failed", description: "Could not remove recipient", variant: "destructive" })
    } finally {
      setBusyRecipientId(null)
    }
  }

  async function handlePreview(recipient: CertificateRecipient) {
    setBusyRecipientId(recipient.id)
    try {
      const result = await downloadCertificate(recipient.id)
      if (!result) {
        toast({ title: "Preview Failed", description: "Could not generate the certificate", variant: "destructive" })
        return
      }

      const blob = new Blob([base64ToBytes(result.base64)], { type: "application/pdf" })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = result.fileName
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000)
    } catch (error) {
      console.error("Certificate preview error:", error)
      toast({ title: "Preview Failed", description: "Could not generate the certificate", variant: "destructive" })
    } finally {
      setBusyRecipientId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-purple-600 border-t-transparent" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-purple-100 p-2 text-purple-700">
            <Award className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Certificates</h1>
            <p className="text-gray-600 mt-1">Generate and email personalised IfEHL certificates</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => loadData(true)}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={handleSendAll}
            disabled={sendingAll || pendingCount === 0 || !template}
            className="flex items-center gap-2 px-4 py-2.5 bg-purple-600 text-white rounded-xl text-sm font-medium hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="h-4 w-4" />
            {sendingAll ? "Sending..." : `Send All Pending (${pendingCount})`}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Recipients</p>
              <p className="text-3xl font-bold text-gray-900 mt-1">{recipients.length}</p>
            </div>
            <div className="w-12 h-12 bg-purple-50 rounded-xl flex items-center justify-center">
              <Users className="h-6 w-6 text-purple-600" />
            </div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Sent</p>
              <p className="text-3xl font-bold text-green-600 mt-1">{sentCount}</p>
            </div>
            <div className="w-12 h-12 bg-green-50 rounded-xl flex items-center justify-center">
              <CheckCircle2 className="h-6 w-6 text-green-600" />
            </div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Pending</p>
              <p className="text-3xl font-bold text-amber-600 mt-1">{pendingCount}</p>
            </div>
            <div className="w-12 h-12 bg-amber-50 rounded-xl flex items-center justify-center">
              <Clock className="h-6 w-6 text-amber-600" />
            </div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Template</p>
              <p className="text-lg font-semibold text-gray-900 mt-2">
                {template ? "Uploaded" : "Not uploaded"}
              </p>
            </div>
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${template ? "bg-blue-50" : "bg-red-50"}`}>
              {template ? (
                <FileText className="h-6 w-6 text-blue-600" />
              ) : (
                <AlertCircle className="h-6 w-6 text-red-600" />
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={handleTemplateUpload} className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-purple-700" />
            <h2 className="font-semibold text-gray-900">1. Certificate Template</h2>
          </div>

          {template ? (
            <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm">
              <p className="font-medium text-green-900">{template.file_name || template.name}</p>
              <p className="text-green-700 mt-1">Uploaded {formatDate(template.uploaded_at)}</p>
              <a
                href={template.blob_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 mt-2 text-green-800 underline"
              >
                <Eye className="h-4 w-4" />
                View template
              </a>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              Upload the certificate PDF before sending any certificates.
            </div>
          )}

          <div>
            <label htmlFor="certificate-template" className="block text-sm font-medium text-gray-700 mb-2">
              Replace certificate PDF
            </label>
            <input
              id="certificate-template"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => setTemplateFile(event.target.files?.[0] || null)}
              className="w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-purple-50 file:px-4 file:py-2 file:text-purple-700 hover:file:bg-purple-100"
            />
          </div>

          <button
            type="submit"
            disabled={!templateFile || isUploadingTemplate}
            className="flex items-center gap-2 px-4 py-2.5 bg-purple-600 text-white rounded-xl text-sm font-medium hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Upload className="h-4 w-4" />
            {isUploadingTemplate ? "Uploading..." : "Upload Template"}
          </button>
        </form>

        <form onSubmit={handleRecipientUpload} className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-purple-700" />
            <h2 className="font-semibold text-gray-900">2. Participant List</h2>
          </div>
          <p className="text-sm text-gray-600">
            Upload CSV, XLSX, or XLS with <code className="rounded bg-gray-100 px-1 py-0.5">name</code>,{" "}
            <code className="rounded bg-gray-100 px-1 py-0.5">email</code>, and{" "}
            <code className="rounded bg-gray-100 px-1 py-0.5">Certificate number</code> columns. Each certificate
            number must be unique.
          </p>

          <div>
            <label htmlFor="certificate-recipients" className="block text-sm font-medium text-gray-700 mb-2">
              Recipient file
            </label>
            <input
              id="certificate-recipients"
              type="file"
              accept=".csv,.txt,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => setRecipientFile(event.target.files?.[0] || null)}
              className="w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-purple-50 file:px-4 file:py-2 file:text-purple-700 hover:file:bg-purple-100"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(event) => setReplaceExisting(event.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
            />
            Replace existing recipients
          </label>

          <button
            type="submit"
            disabled={!recipientFile || isUploadingRecipients}
            className="flex items-center gap-2 px-4 py-2.5 bg-purple-600 text-white rounded-xl text-sm font-medium hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Upload className="h-4 w-4" />
            {isUploadingRecipients ? "Uploading..." : "Upload Recipients"}
          </button>
        </form>
      </div>

      <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-purple-700" />
          <h2 className="font-semibold text-gray-900">3. Certificate Email</h2>
        </div>
        <p className="text-sm text-gray-600">
          Use <code className="rounded bg-gray-100 px-1 py-0.5">{"{{name}}"}</code> to insert the participant&apos;s first name.
          Certificates are sent from <strong>registration@ifehl.org</strong>.
        </p>

        <div>
          <label htmlFor="certificate-subject" className="block text-sm font-medium text-gray-700 mb-2">
            Subject
          </label>
          <input
            id="certificate-subject"
            value={settings.email_subject}
            onChange={(event) => setSettings((current) => ({ ...current, email_subject: event.target.value }))}
            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            required
          />
        </div>

        <div>
          <label htmlFor="certificate-message" className="block text-sm font-medium text-gray-700 mb-2">
            Message
          </label>
          <textarea
            id="certificate-message"
            value={settings.email_message}
            onChange={(event) => setSettings((current) => ({ ...current, email_message: event.target.value }))}
            rows={9}
            className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            required
          />
        </div>

        <button
          type="submit"
          disabled={isSavingSettings}
          className="flex items-center gap-2 px-4 py-2.5 bg-purple-600 text-white rounded-xl text-sm font-medium hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Save className="h-4 w-4" />
          {isSavingSettings ? "Saving..." : "Save Email Settings"}
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <div className="p-5 border-b border-gray-100 flex flex-col lg:flex-row gap-4 lg:items-center lg:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Recipients</h2>
            <p className="text-sm text-gray-500 mt-1">
              Showing {filteredRecipients.length} of {recipients.length}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              placeholder="Search name, email, or number..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            />
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            >
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="sent">Sent</option>
            </select>
          </div>
        </div>

        {filteredRecipients.length === 0 ? (
          <div className="text-center py-16">
            <Users className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500">No recipients found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="text-left px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Name</th>
                  <th className="text-left px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Email</th>
                  <th className="text-left px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Certificate No.</th>
                  <th className="text-left px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                  <th className="text-left px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Sent</th>
                  <th className="text-right px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredRecipients.map((recipient) => (
                  <tr key={recipient.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-5 py-4 text-sm font-medium text-gray-900">{recipient.full_name}</td>
                    <td className="px-5 py-4 text-sm text-gray-600">{recipient.email}</td>
                    <td className="px-5 py-4 text-sm font-medium text-gray-900">
                      {recipient.certificate_number || "—"}
                    </td>
                    <td className="px-5 py-4">
                      {recipient.certificate_sent ? (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-green-100 text-green-800 text-xs font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Sent
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-medium">
                          <Clock className="h-3.5 w-3.5" />
                          Pending
                        </span>
                      )}
                      {recipient.error_message && (
                        <p className="text-xs text-red-600 mt-1 max-w-xs truncate" title={recipient.error_message}>
                          {recipient.error_message}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-500">{formatDate(recipient.sent_at)}</td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handlePreview(recipient)}
                          disabled={!template || busyRecipientId === recipient.id}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg disabled:opacity-40"
                          title="Download certificate preview"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleSendOne(recipient)}
                          disabled={!template || recipient.certificate_sent || busyRecipientId === recipient.id}
                          className="p-2 text-purple-600 hover:bg-purple-50 rounded-lg disabled:opacity-40"
                          title="Send certificate"
                        >
                          <Send className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(recipient)}
                          disabled={busyRecipientId === recipient.id}
                          className="p-2 text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40"
                          title="Remove recipient"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-purple-100 bg-purple-50 p-5 text-sm text-purple-950">
        <div className="flex items-start gap-3">
          <Download className="h-5 w-5 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium">How it works</p>
            <p className="mt-1">
              Upload the certificate PDF, add participants with their unique certificate numbers, then personalise and
              save the email message. Each certificate is generated by covering the sample name and number, then drawing
              the participant&apos;s full name and certificate number in Palatino Italic.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
