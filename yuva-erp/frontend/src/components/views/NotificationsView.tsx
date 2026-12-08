import { Select } from '../ui/Pickers';
import React, { useState } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import type { Student } from '../../types';
import { fillTemplate, openWhatsApp, toLocalISODate, formatDate } from '../utils/helpers';
import { Pager } from '../ui/Pager';
import { ApiError, emailBroadcast } from '../utils/api';
import { usePaged } from '../utils/usePaged';
import { AlertCircle, Bell, Send, CheckCircle2, Edit3, Trash2 } from 'lucide-react';
import { WhatsAppIcon } from '../ui/WhatsAppIcon';
import { PageHeader } from '../ui/PageHeader';

export const NotificationsView: React.FC = () => {
  const {
    templates,
    updateTemplate,
    students,
    batches,
    notificationLogs,
    sendNotification,
    updateNotificationStatus,
    deleteNotification,
    profile
  } = useInstitute();

  const [activeTab, setActiveTab] = useState<'composer' | 'templates' | 'logs'>('composer');
  const [logFilter, setLogFilter] = useState<'all' | 'pending'>('all');
  const [logQuery, setLogQuery] = useState('');

  // Archived students do not get messages
  const activeStudents = students.filter(s => s.status !== 'inactive');

  // Composer State
  const [selectedTemplateId, setSelectedTemplateId] = useState(templates[0]?.id || '');
  const [audienceType, setAudienceType] = useState<'single' | 'batch' | 'defaulters' | 'all'>('single');
  const [selectedStudentId, setSelectedStudentId] = useState(activeStudents[0]?.id || '');
  const [selectedBatchId, setSelectedBatchId] = useState(batches[0]?.id || '');
  const [customBody, setCustomBody] = useState(templates[0]?.templateBody || '');
  // what happened to the message, one line for each way it goes (the parent login, the email): a tick when it went, a cross when it did not
  const [dispatchLines, setDispatchLines] = useState<{ ok: boolean; text: string }[]>([]);

  // Editing a template in the library
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');

  const currentTemplate = templates.find(t => t.id === selectedTemplateId) || templates[0];
  const sampleStudent = activeStudents.find(s => s.id === selectedStudentId) || activeStudents[0];

  // Values for the {{tags}} of one student: only what is really known. A tag the app cannot know (a subject, a time, an
  // occasion) stays in the text, and the message cannot be sent until it is written there.
  const tagValues = (st: Student): Record<string, string | number> => {
    const b = batches.find(item => item.id === st.batchId);
    const net = Math.max(0, st.totalFees - st.discount);
    const bal = Math.max(0, net - st.feePaid);
    const values: Record<string, string | number> = {
      parent_name: st.parentName,
      student_name: st.name,
      roll_no: st.rollNo,
      batch_name: b?.name || 'Class',
      date: toLocalISODate(),
      due_amount: bal.toLocaleString('en-IN'),
      due_date: st.nextDueDate ? formatDate(st.nextDueDate) : 'at the earliest',
      currency: profile.currencySymbol
    };
    if (b?.classroom) values.classroom = b.classroom;
    return values;
  };

  const messageBody = customBody || currentTemplate?.templateBody || '';

  // Live interpolated message
  const previewMessage = sampleStudent ? fillTemplate(messageBody, tagValues(sampleStudent)) : messageBody;

  // who the message goes to
  const audience = (): Student[] => {
    if (audienceType === 'single') return sampleStudent ? [sampleStudent] : [];
    if (audienceType === 'batch') return activeStudents.filter(s => s.batchId === selectedBatchId);
    if (audienceType === 'defaulters') return activeStudents.filter(s => Math.max(0, s.totalFees - s.discount) - s.feePaid > 0);
    return activeStudents;
  };
  // the tags that would reach a parent as they are
  const unfilled = [...new Set(audience().flatMap(st => fillTemplate(messageBody, tagValues(st)).match(/{{\s*\w+\s*}}/g) ?? []))];

  const handleTemplateSelect = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const t = templates.find(item => item.id === templateId);
    if (t) setCustomBody(t.templateBody);
  };

  const handleDirectWhatsApp = () => {
    if (!sampleStudent || !currentTemplate || unfilled.length) return;

    sendNotification({
      type: currentTemplate.type,
      channel: 'whatsapp',
      recipientName: sampleStudent.parentName,
      recipientPhone: sampleStudent.parentPhone,
      studentName: sampleStudent.name,
      studentId: sampleStudent.id,
      content: previewMessage,
      status: 'sent'
    });

    openWhatsApp(sampleStudent.parentPhone, previewMessage);
  };

  const [dispatching, setDispatching] = useState(false);
  const handleDispatchBroadcast = async () => {
    if (!currentTemplate || dispatching || unfilled.length) return;
    const targets = audience();

    const items = targets.map(st => ({ st, message: fillTemplate(messageBody, tagValues(st)) }));
    items.forEach(({ st, message }) => {
      sendNotification({
        type: currentTemplate.type,
        channel: currentTemplate.channel,
        recipientName: st.parentName,
        recipientPhone: st.parentPhone,
        studentName: st.name,
        studentId: st.id,
        content: message,
        status: 'pending'
      });
    });

    const n = targets.length;
    if (n === 0) {
      setDispatchLines([{ ok: false, text: 'No students match this audience, so nothing was sent.' }]);
      setTimeout(() => setDispatchLines([]), 9000);
      return;
    }
    const who = `${n} parent${n === 1 ? '' : 's'}`;
    const inLogin = { ok: true, text: `In the parent login: sent to ${who} (it shows in the bell and on the Notice Board).` };
    setDispatchLines([inLogin, { ok: true, text: 'Email: sending...' }]);

    // and the parents get it by EMAIL too (the parents with an email address)
    setDispatching(true);
    try {
      const r = await emailBroadcast(currentTemplate.title, items.map(({ st, message }) => ({ studentId: st.id, message })));
      const emailLine =
        r.sent > 0
          ? { ok: true, text: `Email: sent to ${r.sent} parent${r.sent === 1 ? '' : 's'}${r.noEmail ? `. ${r.noEmail} parent${r.noEmail === 1 ? ' has' : 's have'} no email address, so no email went to ${r.noEmail === 1 ? 'that parent' : 'them'}.` : '.'}` }
          : { ok: false, text: `Email: NOT sent. ${r.noEmail ? `${r.noEmail === 1 ? 'This parent has' : `These ${r.noEmail} parents have`} no email address. Add it in the student's Edit and send again.` : 'No parent could be reached.'}` };
      setDispatchLines([inLogin, emailLine]);
    } catch (err) {
      const old = err instanceof ApiError && err.status === 404;
      setDispatchLines([
        inLogin,
        {
          ok: false,
          text: old
            ? 'Email: NOT sent. The server is running an old version that cannot send this email. Restart the backend (Ctrl+C, then npm start) and send again.'
            : `Email: NOT sent. ${err instanceof Error ? err.message : 'Something went wrong.'}`
        }
      ]);
    } finally {
      setDispatching(false);
    }
    setTimeout(() => setDispatchLines([]), 20000);
  };

  // WhatsApp stays as it was: the message waits in "Audit Logs" for "Send now" (or the Launch WhatsApp button)
  // the lines that only the bell shows (a new student or teacher) are not messages to the parents
  const parentLogs = notificationLogs.filter(l => l.channel !== 'app' && l.channel !== 'student');

  const pendingLogs = parentLogs.filter(l => l.status === 'pending');
  const lq = logQuery.trim().toLowerCase();
  const shownLogs = (logFilter === 'pending' ? pendingLogs : parentLogs).filter(
    l => !lq || `${l.recipientName} ${l.studentName ?? ''} ${l.content}`.toLowerCase().includes(lq)
  );
  const pagedLogs = usePaged(shownLogs, 20, logFilter + lq);

  const sendNow = (id: string) => {
    const log = notificationLogs.find(l => l.id === id);
    if (!log) return;
    openWhatsApp(log.recipientPhone, log.content);
    updateNotificationStatus(id, 'sent');
  };

  const startEditing = (id: string, body: string) => {
    setEditingTemplateId(id);
    setEditBody(body);
  };

  const saveTemplate = () => {
    if (!editingTemplateId || !editBody.trim()) return;
    updateTemplate(editingTemplateId, editBody.trim());
    if (editingTemplateId === selectedTemplateId) setCustomBody(editBody.trim());
    setEditingTemplateId(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Parent Notifications & Broadcast Center" subtitle="Attendance alerts, fee reminders, exam results and messages to parents on WhatsApp / SMS.">
        <div className="ui-tabs">
          <button
            onClick={() => setActiveTab('composer')}
            aria-pressed={activeTab === 'composer'}
            className="ui-tab"
          >
            Dispatch Composer
          </button>
          <button
            onClick={() => setActiveTab('templates')}
            aria-pressed={activeTab === 'templates'}
            className="ui-tab"
          >
            Templates ({templates.length})
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            aria-pressed={activeTab === 'logs'}
            className="ui-tab"
          >
            Audit Logs ({parentLogs.length})
          </button>
        </div>
      </PageHeader>

      {/* Tab 1: Dispatch Composer */}
      {activeTab === 'composer' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Message Configuration Form */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider text-xs border-b border-slate-100 pb-2">
              1. Broadcast Configuration
            </h3>

            {/* Template Selector */}
            <div>
              <label htmlFor="notifications-select-notification-flow-template" className="block text-xs font-medium text-slate-700 mb-1">
                Select Notification Flow Template
              </label>
              <Select id="notifications-select-notification-flow-template"
                value={selectedTemplateId}
                onChange={e => handleTemplateSelect(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                {templates.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.channel.toUpperCase()})
                  </option>
                ))}
              </Select>
            </div>

            {/* Target Audience */}
            <div>
              <span id="broadcast-audience" className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Parent Audience
              </span>
              <div role="group" aria-labelledby="broadcast-audience" className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setAudienceType('single')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    audienceType === 'single'
                      ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900 ring-1 ring-blue-600/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Specific Student Parent
                </button>
                <button
                  type="button"
                  onClick={() => setAudienceType('batch')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    audienceType === 'batch'
                      ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900 ring-1 ring-blue-600/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Entire Batch Parents
                </button>
                <button
                  type="button"
                  onClick={() => setAudienceType('defaulters')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    audienceType === 'defaulters'
                      ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900 ring-1 ring-blue-600/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  All Fee Defaulters
                </button>
                <button
                  type="button"
                  onClick={() => setAudienceType('all')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    audienceType === 'all'
                      ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900 ring-1 ring-blue-600/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  All Academy Parents
                </button>
              </div>
            </div>

            {/* Audience specific dropdown */}
            {audienceType === 'single' && (
              <div>
                <label htmlFor="notifications-select-candidate" className="block text-xs font-medium text-slate-700 mb-1">Select Candidate</label>
                <Select id="notifications-select-candidate"
                  value={selectedStudentId}
                  onChange={e => setSelectedStudentId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  {activeStudents.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.rollNo}) — Parent: {s.parentName} ({s.parentPhone})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {audienceType === 'batch' && (
              <div>
                <label htmlFor="notifications-select-batch" className="block text-xs font-medium text-slate-700 mb-1">Select Batch</label>
                <Select id="notifications-select-batch"
                  value={selectedBatchId}
                  onChange={e => setSelectedBatchId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  {batches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </Select>
              </div>
            )}

            {/* Message Body Input */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label htmlFor="broadcast-message" className="block text-xs font-medium text-slate-700">Message Content</label>
                <span className="text-[10px] text-slate-400">Supports variable tags</span>
              </div>
              <textarea
                id="broadcast-message"
                rows={5}
                value={customBody}
                onChange={e => setCustomBody(e.target.value)}
                className="w-full p-3 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-sans leading-relaxed"
              />
            </div>

            {/* Tags Pills */}
            <div className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
              <span className="font-semibold text-slate-700 block mb-1">Available Tags:</span>
              <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                {['{{parent_name}}', '{{student_name}}', '{{roll_no}}', '{{batch_name}}', '{{due_amount}}', '{{due_date}}', '{{date}}'].map(tag => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setCustomBody(prev => `${prev} ${tag}`)}
                    className="px-1.5 py-0.5 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            {dispatchLines.length > 0 && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5" role="status">
                <p className="font-semibold text-slate-800">Result</p>
                {dispatchLines.map((l, k) => (
                  <div key={k} className={`flex items-start gap-2 ${l.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {l.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-px" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-px" />}
                    <span>{l.text}</span>
                  </div>
                ))}
                <p className="text-[11px] text-slate-500 pt-1">WhatsApp: open "Audit Logs" and press "Send now" to send it on WhatsApp.</p>
              </div>
            )}

            {unfilled.length > 0 && (
              <p role="alert" className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900">
                Write these in the message box before you send it: <strong className="font-mono">{unfilled.join(' ')}</strong>. The parent would get them as they are.
              </p>
            )}

            {/* Action Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-2">
              {audienceType === 'single' && (
                <button
                  type="button"
                  onClick={handleDirectWhatsApp}
                  disabled={unfilled.length > 0}
                  className="ui-btn ui-btn-primary"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  Launch WhatsApp to Parent
                </button>
              )}

              <button
                type="button"
                onClick={handleDispatchBroadcast}
                disabled={dispatching || unfilled.length > 0}
                className="ui-btn ui-btn-primary"
              >
                <Send className="w-3.5 h-3.5" />
                {dispatching ? 'Sending...' : 'Send to Parent'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">"Send to Parent" puts the message in the parent login (bell and Notice Board) and also sends it to the parent by email.</p>
          </div>

          {/* Right: Live Simulated Mobile Preview */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider text-xs px-1">
              2. Live Recipient Device Preview
            </h3>

            <div className="dark-box bg-slate-900 rounded-xl p-4 shadow-xl max-w-sm mx-auto text-slate-100 border-4 border-slate-800">
              {/* Fake Phone Header */}
              <div className="flex justify-between items-center text-[11px] text-slate-400 pb-2 border-b border-slate-800 mb-3">
                <span className="font-semibold text-slate-200">{profile.name}</span>
                <span>WhatsApp Gateway</span>
              </div>

              {/* Chat Bubble Container */}
              <div className="bg-[#0b141a] rounded-xl p-3 min-h-64 flex flex-col justify-end space-y-3">
                {/* Simulated Outgoing Message Bubble */}
                <div className="bg-[#005c4b] text-[#e9edef] p-3 rounded-xl rounded-tr-none text-xs leading-relaxed relative ml-6">
                  <p className="whitespace-pre-wrap">{previewMessage}</p>
                  <div className="flex justify-end items-center gap-1 mt-2 text-[10px] text-[#d1e7e0]">
                    <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    <span>✓✓</span>
                  </div>
                </div>
              </div>

              <div className="mt-3 text-[11px] text-slate-400 text-center">
                Recipient: <strong className="text-white">{sampleStudent?.parentName}</strong> ({sampleStudent?.parentPhone})
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Templates Library */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map(tpl => (
              <div key={tpl.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{tpl.title}</h4>
                    <span className="text-[11px] text-slate-500 uppercase font-mono">{tpl.channel} · {tpl.type}</span>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedTemplateId(tpl.id);
                      setCustomBody(tpl.templateBody);
                      setActiveTab('composer');
                    }}
                    className="px-2.5 py-1 text-xs text-blue-600 hover:bg-blue-50 border border-blue-200 rounded-md transition-colors"
                  >
                    Use in Composer
                  </button>
                </div>

                {editingTemplateId === tpl.id ? (
                  <div className="space-y-2">
                    <textarea
                      rows={5}
                      value={editBody}
                      onChange={e => setEditBody(e.target.value)}
                      className="w-full p-3 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setEditingTemplateId(null)}
                        className="ui-btn ui-btn-secondary"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={saveTemplate}
                        className="ui-btn ui-btn-primary"
                      >
                        Save Template
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 text-xs text-slate-700 leading-relaxed font-sans">
                    {tpl.templateBody}
                    <button
                      onClick={() => startEditing(tpl.id, tpl.templateBody)}
                      className="mt-2 flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline"
                    >
                      <Edit3 className="w-3 h-3" />
                      Edit text
                    </button>
                  </div>
                )}

                <div className="text-[10px] text-slate-400">
                  Tags: {tpl.availableTags.map(t => `{{${t}}}`).join(', ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Notification Audit Logs */}
      {activeTab === 'logs' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap justify-between items-center gap-3 bg-slate-50/50">
            <h3 className="text-sm font-semibold text-slate-900">
              Notification Gateway Dispatch History ({parentLogs.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Search messages..."
              value={logQuery}
              onChange={e => setLogQuery(e.target.value)}
              placeholder="Search messages..."
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-44 sm:w-56"
            />
              <Select
                value={logFilter}
                onChange={e => setLogFilter(e.target.value as 'all' | 'pending')}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All messages</option>
                <option value="pending">Waiting to be sent ({pendingLogs.length})</option>
              </Select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase">
                <tr>
                  <th className="p-3.5">Timestamp</th>
                  <th className="p-3.5">Recipient & Contact</th>
                  <th className="p-3.5">Student</th>
                  <th className="p-3.5">Channel / Type</th>
                  <th className="p-3.5">Message Content</th>
                  <th className="p-3.5 text-right">Status</th>
                  <th className="p-3.5 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedLogs.items.map(log => (
                  <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="p-3.5 font-mono text-slate-400 whitespace-nowrap">
                      {log.timestamp}
                    </td>

                    <td className="p-3.5">
                      <span className="font-semibold text-slate-900 block">{log.recipientName}</span>
                      <span className="font-mono text-[11px] text-slate-500">{log.recipientPhone}</span>
                    </td>

                    <td className="p-3.5 font-medium text-slate-800">
                      {log.studentName}
                    </td>

                    <td className="p-3.5">
                      <span className="font-semibold text-slate-800 uppercase text-[10px] block">
                        {log.channel}
                      </span>
                      <span className="text-[11px] text-slate-400 capitalize">
                        {log.type.replace(/_/g, ' ')}
                      </span>
                    </td>

                    <td className="p-3.5 text-slate-600 max-w-sm truncate">
                      {log.content}
                    </td>

                    <td className="p-3.5 text-right">
                      {log.status === 'pending' ? (
                        <button
                          onClick={() => sendNow(log.id)}
                          className="ui-btn ui-btn-primary ui-btn-sm"
                        >
                          <WhatsAppIcon className="w-3 h-3" />
                          Send now
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded capitalize">
                          {log.status === 'sent' ? 'Sent' : log.status}
                        </span>
                      )}
                    </td>

                    <td className="p-3.5 text-right">
                      <button
                        onClick={() => deleteNotification(log.id)}
                        aria-label="Delete this message"
                        title="Delete this message"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {shownLogs.length === 0 && <p className="p-8 text-center text-xs text-slate-400">No messages here.</p>}
          <Pager {...pagedLogs} onPage={pagedLogs.setPage} />
        </div>
      )}
    </div>
  );
};
