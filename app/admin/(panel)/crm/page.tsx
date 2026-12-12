'use client';

import React, { useEffect, useMemo, useState } from 'react';

type Lead = {
  _id: string;
  company: string;
  contactName: string;
  jobTitle?: string;
  email?: string;
  phone?: string;
  city?: string;
  industry?: string;
  source?: string;
  priority: 'High' | 'Medium' | 'Low';
  stage: string;
  estimatedValue?: number;
  expectedCloseDate?: string | null;
  nextFollowUpDate?: string | null;
  assignedToName?: string | null;
  createdAt?: string;
};

type Task = {
  _id: string;
  title: string;
  leadId?: string | null;
  dueDate: string;
  priority: string;
  status: 'Pending' | 'Completed' | 'Cancelled';
};

type Dashboard = {
  totalActiveLeads: number;
  newLeadsThisMonth: number;
  won: number;
  lost: number;
  totalPipelineValue: number;
  weightedPipelineValue: number;
  conversionRate: number;
  dueToday: number;
  overdue: number;
  awaitingQuotes: number;
  byStage: { stage: string; count: number; value: number }[];
};

const STAGES = [
  'New Lead', 'Contacted', 'Interested', 'Qualified', 'Quote Requested',
  'Quote Sent', 'Negotiation', 'Won', 'Lost', 'Follow Up Later',
];

const emptyLead = {
  company: '', contactName: '', jobTitle: '', email: '', phone: '',
  city: 'Dammam', industry: '', website: '', source: 'Manual', priority: 'Medium',
  stage: 'New Lead', estimatedValue: 0, notes: '',
};

export default function CrmPage() {
  const [tab, setTab] = useState<'dashboard' | 'leads' | 'pipeline' | 'tasks'>('dashboard');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [showLeadModal, setShowLeadModal] = useState(false);
  const [leadForm, setLeadForm] = useState<any>(emptyLead);
  const [selectedLead, setSelectedLead] = useState<any>(null);
  const [activityText, setActivityText] = useState('');
  const [activityType, setActivityType] = useState('Phone Call');

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/crm/dashboard');
      if (!res.ok) throw new Error('dashboard');
      setDashboard(await res.json());
    } catch {
      setError('تعذر تحميل لوحة CRM.');
    } finally {
      setLoading(false);
    }
  };

  const loadLeads = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (stageFilter !== 'all') params.set('stage', stageFilter);
      const res = await fetch(`/api/crm/leads?${params.toString()}`);
      if (!res.ok) throw new Error('leads');
      const data = await res.json();
      setLeads(data.leads || []);
      setTotalPages(data.pagination?.totalPages || 1);
    } catch {
      setError('تعذر تحميل العملاء.');
    } finally {
      setLoading(false);
    }
  };

  const loadTasks = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/crm/tasks?view=all');
      if (!res.ok) throw new Error('tasks');
      setTasks(await res.json());
    } catch {
      setError('تعذر تحميل المهام.');
    } finally {
      setLoading(false);
    }
  };

  const loadLeadDetail = async (id: string) => {
    try {
      const res = await fetch(`/api/crm/leads/${id}`);
      if (!res.ok) throw new Error('detail');
      setSelectedLead(await res.json());
    } catch {
      setError('تعذر تحميل تفاصيل العميل.');
    }
  };

  useEffect(() => {
    if (tab === 'dashboard') loadDashboard();
    if (tab === 'leads') loadLeads();
    if (tab === 'pipeline') loadLeads();
    if (tab === 'tasks') loadTasks();
  }, [tab, page, search, stageFilter]);

  const createLead = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/crm/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(leadForm),
      });
      if (!res.ok) throw new Error('create');
      setShowLeadModal(false);
      setLeadForm(emptyLead);
      loadLeads();
      loadDashboard();
    } catch {
      setError('تعذر إنشاء العميل.');
    }
  };

  const updateStage = async (id: string, stage: string) => {
    try {
      await fetch(`/api/crm/leads/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage }),
      });
      loadLeads();
      loadDashboard();
    } catch {
      setError('تعذر تحديث المرحلة.');
    }
  };

  const addActivity = async () => {
    if (!selectedLead || !activityText.trim()) return;
    try {
      await fetch(`/api/crm/leads/${selectedLead.lead._id}/activities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: activityType, summary: activityText }),
      });
      setActivityText('');
      loadLeadDetail(selectedLead.lead._id);
    } catch {
      setError('تعذر إضافة النشاط.');
    }
  };

  const completeTask = async (id: string) => {
    try {
      await fetch('/api/crm/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: 'Completed' }),
      });
      loadTasks();
    } catch {
      setError('تعذر إكمال المهمة.');
    }
  };

  const leadsByStage = useMemo(() => {
    const grouped: Record<string, Lead[]> = {};
    for (const stage of STAGES) grouped[stage] = [];
    for (const lead of leads) {
      if (!grouped[lead.stage]) grouped[lead.stage] = [];
      grouped[lead.stage].push(lead);
    }
    return grouped;
  }, [leads]);

  const todayTasks = tasks.filter((task) => {
    const date = new Date(task.dueDate);
    const now = new Date();
    return task.status === 'Pending' && date.toDateString() === now.toDateString();
  });
  const overdueTasks = tasks.filter((task) => task.status === 'Pending' && new Date(task.dueDate) < new Date(new Date().toDateString()));
  const upcomingTasks = tasks.filter((task) => task.status === 'Pending' && new Date(task.dueDate) > new Date(new Date().toDateString() + ' 23:59'));
  const completedTasks = tasks.filter((task) => task.status === 'Completed');

  return (
    <div dir="rtl" className="space-y-6 text-right font-sans">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-gradient-to-r from-amber-500/10 via-amber-50/30 to-transparent p-6 rounded-3xl border border-amber-200/60 shadow-xs">
        <div>
          <span className="inline-block text-xs font-black text-amber-600 bg-amber-100/80 px-3 py-1 rounded-full mb-2">إدارة العملاء والمبيعات</span>
          <h1 className="text-2xl font-black text-slate-800 tracking-tight">CRM & Sales</h1>
          <p className="text-xs text-slate-600 font-medium mt-0.5">متابعة العملاء، المبيعات، المهام، والأنشطة</p>
        </div>
        <button onClick={() => setShowLeadModal(true)} className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-900 shadow-sm hover:bg-amber-500">+ إضافة عميل</button>
      </div>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-rose-600 font-bold text-xs">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {[
          ['dashboard', 'لوحة التحكم'],
          ['leads', 'العملاء'],
          ['pipeline', 'خط المبيعات'],
          ['tasks', 'المهام'],
        ].map(([key, label]) => (
          <button key={key} onClick={() => setTab(key as any)} className={`rounded-xl px-4 py-2 text-xs font-bold ${tab === key ? 'bg-amber-400 text-slate-900' : 'bg-white border border-slate-200 text-slate-700'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'dashboard' && dashboard && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[
            ['إجمالي العملاء النشطين', dashboard.totalActiveLeads],
            ['عملاء جدد هذا الشهر', dashboard.newLeadsThisMonth],
            ['صفقات ناجحة', dashboard.won],
            ['صفقات خاسرة', dashboard.lost],
            ['قيمة خط المبيعات', dashboard.totalPipelineValue],
            ['القيمة المرجحة', dashboard.weightedPipelineValue],
            ['معدل التحويل', `${Math.round(dashboard.conversionRate * 100)}%`],
            ['متابعات اليوم', dashboard.dueToday],
            ['متابعات متأخرة', dashboard.overdue],
            ['عروض بانتظار الرد', dashboard.awaitingQuotes],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] text-slate-500 font-bold">{label}</p>
              <p className="text-xl font-black text-slate-800 mt-1">{value}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'leads' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="بحث..." className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <select value={stageFilter} onChange={(e) => { setStageFilter(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 px-3 py-2 text-xs">
              <option value="all">كل المراحل</option>
              {STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
            </select>
            <a href="/api/crm/leads/export" className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white text-center">تصدير CSV</a>
            <label className="rounded-xl bg-amber-100 px-4 py-2 text-xs font-bold text-amber-800 text-center cursor-pointer">
              استيراد
              <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const previewForm = new FormData();
                previewForm.append('file', file);
                const previewRes = await fetch('/api/crm/leads/import', { method: 'POST', body: previewForm });
                const previewData = await previewRes.json();
                if (!previewRes.ok) { setError(previewData.message || 'فشل المعاينة'); return; }
                if (!window.confirm(`استيراد ${previewData.valid} صف صالح من ${previewData.total}؟`)) return;
                const commitForm = new FormData();
                commitForm.append('file', file);
                commitForm.append('commit', 'true');
                const commitRes = await fetch('/api/crm/leads/import', { method: 'POST', body: commitForm });
                const commitData = await commitRes.json();
                if (!commitRes.ok) { setError(commitData.message || 'فشل الاستيراد'); return; }
                setError(`تم استيراد ${commitData.imported} عميل.`);
                loadLeads();
                loadDashboard();
              }} />
            </label>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-3 text-right">الشركة</th>
                  <th className="p-3 text-right">الشخص</th>
                  <th className="p-3 text-right">المرحلة</th>
                  <th className="p-3 text-right">الأولوية</th>
                  <th className="p-3 text-right">القيمة</th>
                  <th className="p-3 text-right">المتابعة</th>
                  <th className="p-3 text-right">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => (
                  <tr key={lead._id} className="border-t border-slate-100">
                    <td className="p-3 font-bold">{lead.company}</td>
                    <td className="p-3">{lead.contactName}</td>
                    <td className="p-3">{lead.stage}</td>
                    <td className="p-3">{lead.priority}</td>
                    <td className="p-3">{lead.estimatedValue || 0}</td>
                    <td className="p-3">{lead.nextFollowUpDate ? new Date(lead.nextFollowUpDate).toLocaleDateString() : '-'}</td>
                    <td className="p-3">
                      <button onClick={() => loadLeadDetail(lead._id)} className="text-amber-600 font-bold">عرض</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="rounded-lg border px-3 py-1 text-xs disabled:opacity-40">السابق</button>
            <span className="text-xs font-bold">{page} / {totalPages}</span>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border px-3 py-1 text-xs disabled:opacity-40">التالي</button>
          </div>
        </div>
      )}

      {tab === 'pipeline' && (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {STAGES.map((stage) => (
            <div key={stage} className="rounded-2xl border border-slate-200 bg-slate-50 p-3 min-h-[200px]">
              <h3 className="text-xs font-black text-slate-700 mb-2">{stage} ({leadsByStage[stage]?.length || 0})</h3>
              <div className="space-y-2">
                {(leadsByStage[stage] || []).map((lead) => (
                  <div key={lead._id} className="rounded-xl bg-white border border-slate-200 p-2 shadow-xs">
                    <p className="text-xs font-bold text-slate-800">{lead.company}</p>
                    <p className="text-[10px] text-slate-500">{lead.contactName}</p>
                    <select value={lead.stage} onChange={(e) => updateStage(lead._id, e.target.value)} className="mt-1 w-full text-[10px] border rounded-lg px-1 py-1">
                      {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-4">
          {[
            ['متابعات اليوم', todayTasks],
            ['متابعات متأخرة', overdueTasks],
            ['قادمة', upcomingTasks],
            ['مكتملة', completedTasks],
          ].map(([label, items]: any) => (
            <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-black text-slate-800 mb-2">{label} ({items.length})</h3>
              <div className="space-y-2">
                {items.map((task: Task) => (
                  <div key={task._id} className="flex items-center justify-between rounded-xl border border-slate-100 p-2">
                    <div>
                      <p className="text-xs font-bold text-slate-800">{task.title}</p>
                      <p className="text-[10px] text-slate-500">{new Date(task.dueDate).toLocaleString()}</p>
                    </div>
                    {task.status === 'Pending' && (
                      <button onClick={() => completeTask(task._id)} className="text-[10px] font-bold text-emerald-600">إكمال</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-3xl rounded-3xl bg-white p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-black text-slate-800">{selectedLead.lead.company}</h2>
              <button onClick={() => setSelectedLead(null)} className="text-slate-500 font-bold">إغلاق</button>
            </div>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <p><span className="font-bold">الشخص:</span> {selectedLead.lead.contactName}</p>
                <p><span className="font-bold">المرحلة:</span> {selectedLead.lead.stage}</p>
                <p><span className="font-bold">القيمة:</span> {selectedLead.lead.estimatedValue || 0} ر.س</p>
                <p><span className="font-bold">المتابعة:</span> {selectedLead.lead.nextFollowUpDate ? new Date(selectedLead.lead.nextFollowUpDate).toLocaleDateString() : '-'}</p>
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-800 mb-2">الأنشطة</h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {(selectedLead.activities || []).map((activity: any) => (
                    <div key={activity._id} className="rounded-xl border border-slate-100 p-2 text-xs">
                      <p className="font-bold">{activity.type}</p>
                      <p>{activity.summary}</p>
                      <p className="text-[10px] text-slate-500">{new Date(activity.createdAt).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-800 mb-2">عروض الأسعار</h3>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {(selectedLead.quotations || []).map((quote: any) => (
                    <div key={quote._id} className="rounded-xl border border-slate-100 p-2 text-xs">
                      {quote.quoteNumber || quote._id} - {quote.status} - {quote.totalPrice || quote.quotationPrice || 0} ر.س
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <select value={activityType} onChange={(e) => setActivityType(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs">
                  {['Phone Call', 'WhatsApp', 'Email', 'Meeting', 'Site Visit', 'Quotation Sent', 'Internal Note', 'Other'].map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
                <textarea value={activityText} onChange={(e) => setActivityText(e.target.value)} placeholder="ملخص النشاط..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs min-h-[80px]" />
                <button onClick={addActivity} className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-900">تسجيل نشاط</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showLeadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-black text-slate-800">إضافة عميل</h2>
              <button onClick={() => setShowLeadModal(false)} className="text-slate-500 font-bold">إغلاق</button>
            </div>
            <form onSubmit={createLead} className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <input required value={leadForm.company} onChange={(e) => setLeadForm({ ...leadForm, company: e.target.value })} placeholder="اسم الشركة" className="rounded-xl border border-slate-200 px-3 py-2" />
              <input required value={leadForm.contactName} onChange={(e) => setLeadForm({ ...leadForm, contactName: e.target.value })} placeholder="اسم الشخص" className="rounded-xl border border-slate-200 px-3 py-2" />
              <input value={leadForm.jobTitle} onChange={(e) => setLeadForm({ ...leadForm, jobTitle: e.target.value })} placeholder="المسمى الوظيفي" className="rounded-xl border border-slate-200 px-3 py-2" />
              <input value={leadForm.email} onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })} placeholder="البريد الإلكتروني" className="rounded-xl border border-slate-200 px-3 py-2" />
              <input value={leadForm.phone} onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })} placeholder="الهاتف" className="rounded-xl border border-slate-200 px-3 py-2" />
              <input value={leadForm.city} onChange={(e) => setLeadForm({ ...leadForm, city: e.target.value })} placeholder="المدينة" className="rounded-xl border border-slate-200 px-3 py-2" />
              <input value={leadForm.industry} onChange={(e) => setLeadForm({ ...leadForm, industry: e.target.value })} placeholder="القطاع" className="rounded-xl border border-slate-200 px-3 py-2" />
              <input value={leadForm.website} onChange={(e) => setLeadForm({ ...leadForm, website: e.target.value })} placeholder="الموقع" className="rounded-xl border border-slate-200 px-3 py-2" />
              <select value={leadForm.priority} onChange={(e) => setLeadForm({ ...leadForm, priority: e.target.value })} className="rounded-xl border border-slate-200 px-3 py-2">
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
              <select value={leadForm.stage} onChange={(e) => setLeadForm({ ...leadForm, stage: e.target.value })} className="rounded-xl border border-slate-200 px-3 py-2">
                {STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
              </select>
              <input type="number" value={leadForm.estimatedValue} onChange={(e) => setLeadForm({ ...leadForm, estimatedValue: Number(e.target.value) })} placeholder="القيمة التقديرية" className="rounded-xl border border-slate-200 px-3 py-2" />
              <textarea value={leadForm.notes} onChange={(e) => setLeadForm({ ...leadForm, notes: e.target.value })} placeholder="ملاحظات" className="md:col-span-2 rounded-xl border border-slate-200 px-3 py-2 min-h-[80px]" />
              <button type="submit" className="md:col-span-2 rounded-xl bg-amber-400 px-4 py-2 font-black text-slate-900">حفظ</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}