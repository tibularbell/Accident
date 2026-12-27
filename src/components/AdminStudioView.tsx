import React, { useEffect, useState } from 'react';
import { Database, Plus, Shield, Trash2, Users } from 'lucide-react';
import {
  deleteCustomField,
  fetchAllUsers,
  fetchAuditLogs,
  saveCustomField,
  seedSampleIncidents,
  updateUserAccess,
} from '../services/accidentService';
import {
  type AuditLog,
  BLUEPRINT_LIMITS,
  type CustomFieldDefinition,
  type CustomFieldType,
  type FormSection,
  SECTION_LABELS,
  THAI_PROVINCES,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../types/accident';

interface AdminStudioViewProps {
  currentUser: UserProfile;
  customFields: CustomFieldDefinition[];
  onNotify: (msg: string) => void;
}

export const AdminStudioView: React.FC<AdminStudioViewProps> = ({
  currentUser,
  customFields,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'fields' | 'users' | 'audit'>('fields');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingSub, setLoadingSub] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // New custom field form state
  const [fieldKey, setFieldKey] = useState('');
  const [label, setLabel] = useState('');
  const [section, setSection] = useState<FormSection>('incident');
  const [fieldType, setFieldType] = useState<CustomFieldType>('text');
  const [optionsText, setOptionsText] = useState('');
  const [required, setRequired] = useState(false);
  const [savingField, setSavingField] = useState(false);

  const isAdmin = currentUser.role === 'admin';

  useEffect(() => {
    if (!isAdmin) return;
    if (activeTab === 'users') {
      setLoadingSub(true);
      fetchAllUsers()
        .then(setUsers)
        .finally(() => setLoadingSub(false));
    } else if (activeTab === 'audit') {
      setLoadingSub(true);
      fetchAuditLogs()
        .then(setAuditLogs)
        .finally(() => setLoadingSub(false));
    }
  }, [activeTab, isAdmin]);

  const handleAddField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !fieldKey.trim()) return;
    setSavingField(true);
    try {
      await saveCustomField(
        null,
        {
          fieldKey: fieldKey.trim().replace(/[^a-zA-Z0-9_]/g, '_'),
          label: label.trim(),
          section,
          fieldType,
          options:
            fieldType === 'select'
              ? optionsText
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [],
          required,
          enabled: true,
          order: customFields.length + 1,
        },
        currentUser
      );
      setFieldKey('');
      setLabel('');
      setOptionsText('');
      setRequired(false);
      onNotify('เพิ่มฟิลด์กำหนดเองเรียบร้อยแล้ว');
    } finally {
      setSavingField(false);
    }
  };

  const handleToggleField = async (fld: CustomFieldDefinition) => {
    await saveCustomField(
      fld,
      {
        fieldKey: fld.fieldKey,
        label: fld.label,
        section: fld.section,
        fieldType: fld.fieldType,
        options: fld.options,
        required: fld.required,
        enabled: !fld.enabled,
        order: fld.order,
      },
      currentUser
    );
    onNotify(`อัปเดตสถานะฟิลด์ "${fld.label}" แล้ว`);
  };

  const handleDeleteField = async (fld: CustomFieldDefinition) => {
    await deleteCustomField(fld.id, fld.label, currentUser);
    onNotify(`ลบฟิลด์ "${fld.label}" แล้ว`);
  };

  const handleUpdateUser = async (
    target: UserProfile,
    role: UserRole,
    status: UserStatus,
    assignedProvince?: string
  ) => {
    const nextProv =
      assignedProvince !== undefined ? assignedProvince : target.assignedProvince || '';
    await updateUserAccess(target, role, status, target.agency, currentUser, nextProv);
    setUsers((prev) =>
      prev.map((u) =>
        u.uid === target.uid
          ? { ...u, role, status, assignedProvince: nextProv === 'all' ? '' : nextProv }
          : u
      )
    );
    onNotify(`อัปเดตสิทธิ์และขอบเขตพื้นที่ของ ${target.displayName} เรียบร้อยแล้ว`);
  };

  const handleSeedSamples = async () => {
    setSeeding(true);
    try {
      const count = await seedSampleIncidents(currentUser);
      onNotify(`สร้างข้อมูลตัวอย่างมาตรฐาน 27 มิ.ย. 2565 จำนวน ${count} เคสสำเร็จ`);
    } finally {
      setSeeding(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          ฟิลด์ข้อมูลเพิ่มเติมของหน่วยงาน
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          การเพิ่มหรือแก้ไขโครงสร้างฟิลด์และการอนุมัติสิทธิ์ผู้ใช้สงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin)
        </p>
        <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {customFields.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">ยังไม่มีฟิลด์กำหนดเองเพิ่มเติม</p>
          ) : (
            customFields.map((fld) => (
              <div key={fld.id} className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">{fld.label}</p>
                  <p className="text-slate-500 dark:text-slate-400">
                    {SECTION_LABELS[fld.section]} · {fld.fieldType}
                  </p>
                </div>
                <span className="font-mono text-slate-500">
                  {fld.enabled ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Sub-navigation & Sample Seeder */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => setActiveTab('fields')}
            className={`min-h-[38px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'fields'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            ปรับแต่งฟิลด์ฟอร์ม
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'users'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>สิทธิ์ผู้ใช้งาน (RBAC)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'audit'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            <span>บันทึกความปลอดภัย (Audit)</span>
          </button>
        </div>

        <button
          type="button"
          disabled={seeding}
          onClick={() => void handleSeedSamples()}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
        >
          <Database className="h-3.5 w-3.5" />
          <span>{seeding ? 'กำลังสร้างตัวอย่าง...' : 'เพิ่มชุดข้อมูลตัวอย่าง (6 เคส)'}</span>
        </button>
      </div>

      {activeTab === 'fields' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => void handleAddField(e)}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              สร้างฟิลด์เพิ่มเติมในแบบฟอร์ม 27 มิ.ย. 2565
            </h3>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                ชื่อหัวข้อฟิลด์ (ภาษาไทย/อังกฤษ) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.fieldLabelMax}
                placeholder="เช่น รหัสสายทางหลวง / การตรวจสภาพเบรก"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                รหัสฟิลด์ (ภาษาอังกฤษ/ตัวเลข/`_` เท่านั้น) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.fieldKeyMax}
                placeholder="เช่น highway_code"
                value={fieldKey}
                onChange={(e) =>
                  setFieldKey(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))
                }
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  หมวดที่แสดง
                </label>
                <select
                  value={section}
                  onChange={(e) => setSection(e.target.value as FormSection)}
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {Object.entries(SECTION_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  ชนิดข้อมูล
                </label>
                <select
                  value={fieldType}
                  onChange={(e) => setFieldType(e.target.value as CustomFieldType)}
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="text">ข้อความสั้น (Text)</option>
                  <option value="number">ตัวเลข (Number)</option>
                  <option value="select">ตัวเลือก (Dropdown)</option>
                  <option value="boolean">ใช่/ไม่ใช่ (Checkbox)</option>
                  <option value="date">วันที่ (Date)</option>
                </select>
              </div>
            </div>

            {fieldType === 'select' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  รายการตัวเลือก (คั่นด้วยเครื่องหมายจุลภาค `,`)
                </label>
                <input
                  type="text"
                  placeholder="เช่น ปกติ, ชำรุด, อยู่ระหว่างซ่อมแซม"
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            )}

            <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={required}
                onChange={(e) => setRequired(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              <span>กำหนดให้เป็นฟิลด์บังคับกรอก</span>
            </label>

            <button
              type="submit"
              disabled={savingField}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <Plus className="h-4 w-4" />
              <span>{savingField ? 'กำลังเพิ่มฟิลด์...' : 'เพิ่มฟิลด์ลงแบบฟอร์ม'}</span>
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              รายการฟิลด์กำหนดเองทั้งหมด ({customFields.length})
            </h3>
            {customFields.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                ยังไม่มีฟิลด์กำหนดเอง คุณสามารถเพิ่มฟิลด์จากฝั่งซ้ายเพื่อให้แสดงในแบบฟอร์มบันทึกข้อมูลทันที
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {customFields.map((fld) => (
                  <div
                    key={fld.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {fld.label}
                        {fld.required && <span className="ml-1 text-red-600">*</span>}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{fld.fieldKey}</span> ·{' '}
                        {SECTION_LABELS[fld.section]} · {fld.fieldType}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleField(fld)}
                        className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-medium ${
                          fld.enabled
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {fld.enabled ? 'เปิดใช้งาน' : 'ปิดไว้'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteField(fld)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                        aria-label={`ลบฟิลด์ ${fld.label}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              จัดการบัญชีเจ้าหน้าที่และบทบาท (RBAC)
            </h3>
          </div>
          {loadingSub ? (
            <p className="p-5 text-sm text-slate-500">กำลังโหลดรายชื่อผู้ใช้...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    <th className="px-4 py-3 font-medium">ชื่อ / อีเมล</th>
                    <th className="px-4 py-3 font-medium">หน่วยงาน</th>
                    <th className="px-4 py-3 font-medium">ขอบเขตจังหวัด</th>
                    <th className="px-4 py-3 font-medium">บทบาท</th>
                    <th className="px-4 py-3 font-medium">สถานะ</th>
                    <th className="px-4 py-3 text-right font-medium">กำหนดสิทธิ์</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {u.displayName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {u.email}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{u.agency}</td>
                      <td className="px-4 py-3">
                        {u.role === 'admin' ? (
                          <span className="text-[11px] font-medium text-sky-600 dark:text-sky-400">
                            ทุกจังหวัด (Admin)
                          </span>
                        ) : (
                          <select
                            value={u.assignedProvince || 'all'}
                            onChange={(e) =>
                              void handleUpdateUser(u, u.role, u.status, e.target.value)
                            }
                            aria-label={`จำกัดจังหวัดของ ${u.displayName}`}
                            className="min-h-[32px] rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          >
                            <option value="all">ทุกจังหวัด (ไม่จำกัด)</option>
                            {THAI_PROVINCES.map((p) => (
                              <option key={p} value={p}>
                                เฉพาะ จ.{p}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-200">
                        {u.role}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-medium ${
                            u.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : u.status === 'pending'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {u.status === 'active'
                            ? 'อนุมัติแล้ว'
                            : u.status === 'pending'
                              ? 'รออนุมัติ'
                              : 'ระงับสิทธิ์'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={u.uid === currentUser.uid}
                            onClick={() => void handleUpdateUser(u, 'officer', 'active')}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            อนุมัติเป็น Officer
                          </button>
                          <button
                            type="button"
                            disabled={u.uid === currentUser.uid}
                            onClick={() => void handleUpdateUser(u, 'admin', 'active')}
                            className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-40 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                          >
                            ตั้งเป็น Admin
                          </button>
                          <button
                            type="button"
                            disabled={u.uid === currentUser.uid}
                            onClick={() => void handleUpdateUser(u, 'pending', 'suspended')}
                            className="rounded-md border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-40 dark:border-red-900/50 dark:text-red-400"
                          >
                            ระงับ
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
      )}

      {activeTab === 'audit' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              บันทึกกิจกรรมความปลอดภัยล่าสุด (Immutable Audit Trail)
            </h3>
          </div>
          {loadingSub ? (
            <p className="p-5 text-sm text-slate-500">กำลังโหลดบันทึก...</p>
          ) : auditLogs.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">ยังไม่มีบันทึกกิจกรรม</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{log.summary}</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      ผู้ดำเนินการ: {log.actorName} · รหัส: <span className="font-mono">{log.action}</span>
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">{log.targetId}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
