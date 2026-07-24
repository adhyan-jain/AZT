"use client";

import { useState } from "react";

const defaultDirectory = [
  {
    id: 1,
    city: "Jaipur",
    address: "Raj Path, Jaipur - 302001",
    phone: "+91-141-2345678",
    email: "jaipur@allzonetimes.com",
  },
  {
    id: 2,
    city: "Jodhpur",
    address: "Uchch Road, Jodhpur - 342001",
    phone: "+91-291-2345678",
    email: "jodhpur@allzonetimes.com",
  },
  {
    id: 3,
    city: "Udaipur",
    address: "Lake Side, Udaipur - 313001",
    phone: "+91-294-2345678",
    email: "udaipur@allzonetimes.com",
  },
  {
    id: 4,
    city: "Ajmer",
    address: "Dargah Road, Ajmer - 305001",
    phone: "+91-145-2345678",
    email: "ajmer@allzonetimes.com",
  },
  {
    id: 5,
    city: "Kota",
    address: "Railway Road, Kota - 324001",
    phone: "+91-744-2345678",
    email: "kota@allzonetimes.com",
  },
];

export default function AdminDirectoryPage() {
  const [offices, setOffices] = useState(defaultDirectory);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    city: "",
    address: "",
    phone: "",
    email: "",
  });
  const [addingNew, setAddingNew] = useState(false);
  const [newForm, setNewForm] = useState({
    city: "",
    address: "",
    phone: "",
    email: "",
  });

  const startEditing = (office: any) => {
    setEditingId(office.id);
    setEditForm({
      city: office.city,
      address: office.address,
      phone: office.phone,
      email: office.email,
    });
  };

  const saveEdit = (id: number) => {
    setOffices(
      offices.map((office) =>
        office.id === id ? { ...office, ...editForm } : office,
      ),
    );
    setEditingId(null);
  };

  const deleteOffice = (id: number) => {
    setOffices(offices.filter((office) => office.id !== id));
  };

  const addNewOffice = () => {
    const newId = Math.max(...offices.map((o) => o.id), 0) + 1;
    setOffices([
      ...offices,
      {
        id: newId,
        ...newForm,
      },
    ]);
    setNewForm({ city: "", address: "", phone: "", email: "" });
    setAddingNew(false);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <h1 className="text-4xl font-bold text-newspaper-red mb-2">Admin — Directory Management</h1>
      <p className="text-muted mb-8">Manage regional offices and contact information.</p>

      {addingNew ? (
        <div className="bg-cream border-2 border-newspaper-red p-6 mb-8">
          <h2 className="text-xl font-bold text-charcoal mb-4">Add New Office</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
            <div>
              <label htmlFor="new-city" className="sr-only">City</label>
              <input
                id="new-city"
                type="text"
                placeholder="City"
                value={newForm.city}
                onChange={(e) => setNewForm({ ...newForm, city: e.target.value })}
                className="w-full px-4 py-2 border border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-newspaper-red"
              />
            </div>
            <div>
              <label htmlFor="new-address" className="sr-only">Address</label>
              <input
                id="new-address"
                type="text"
                placeholder="Address"
                value={newForm.address}
                onChange={(e) => setNewForm({ ...newForm, address: e.target.value })}
                className="w-full px-4 py-2 border border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-newspaper-red"
              />
            </div>
            <div>
              <label htmlFor="new-phone" className="sr-only">Phone</label>
              <input
                id="new-phone"
                type="tel"
                placeholder="Phone"
                value={newForm.phone}
                onChange={(e) => setNewForm({ ...newForm, phone: e.target.value })}
                className="w-full px-4 py-2 border border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-newspaper-red"
              />
            </div>
            <div>
              <label htmlFor="new-email" className="sr-only">Email</label>
              <input
                id="new-email"
                type="email"
                placeholder="Email"
                value={newForm.email}
                onChange={(e) => setNewForm({ ...newForm, email: e.target.value })}
                className="w-full px-4 py-2 border border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-newspaper-red"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={addNewOffice} className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-green-600">Add</button>
            <button onClick={() => setAddingNew(false)} className="px-4 py-2 bg-gray-400 text-white rounded hover:bg-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-gray-500">Cancel</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAddingNew(true)} className="mb-8 px-6 py-2 bg-newspaper-red text-white rounded hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-newspaper-red">+ Add New Office</button>
      )}

      {/* Offices List */}
      <div className="space-y-4">
        {offices.map((office) => (
          <div key={office.id} className="border border-border p-4 rounded">
                {editingId === office.id ? (
              // Edit Mode
              <div>
                <h3 className="font-bold text-charcoal mb-3">Edit Mode</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                  <div>
                    <label htmlFor={`edit-city-${office.id}`} className="sr-only">City</label>
                    <input id={`edit-city-${office.id}`} type="text" value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} className="w-full px-3 py-2 border border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-newspaper-red" />
                  </div>
                  <div>
                    <label htmlFor={`edit-address-${office.id}`} className="sr-only">Address</label>
                    <input id={`edit-address-${office.id}`} type="text" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="w-full px-3 py-2 border border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-newspaper-red" />
                  </div>
                  <div>
                    <label htmlFor={`edit-phone-${office.id}`} className="sr-only">Phone</label>
                    <input id={`edit-phone-${office.id}`} type="tel" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} className="w-full px-3 py-2 border border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-newspaper-red" />
                  </div>
                  <div>
                    <label htmlFor={`edit-email-${office.id}`} className="sr-only">Email</label>
                    <input id={`edit-email-${office.id}`} type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="w-full px-3 py-2 border border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-newspaper-red" />
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => saveEdit(office.id)} className="px-3 py-1 bg-green-600 text-white text-sm rounded hover:bg-green-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-green-600">Save</button>
                  <button onClick={() => setEditingId(null)} className="px-3 py-1 bg-gray-400 text-white text-sm rounded hover:bg-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-gray-500">Cancel</button>
                </div>
              </div>
            ) : (
              // View Mode
              <div className="flex justify-between items-start">
                <div className="flex-1">
                  <h3 className="text-lg font-bold text-newspaper-red mb-2">{office.city}</h3>
                  <p className="text-sm text-charcoal mb-1"><span aria-hidden="true">📍</span> {office.address}</p>
                  <p className="text-sm text-charcoal mb-1"><span aria-hidden="true">📞</span> {office.phone}</p>
                  <p className="text-sm text-charcoal"><span aria-hidden="true">✉</span> {office.email}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => startEditing(office)} className="px-3 py-1 bg-newspaper-red text-white text-sm rounded hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-newspaper-red" aria-label={`Edit ${office.city} office`}>Edit</button>
                  <button onClick={() => deleteOffice(office.id)} className="px-3 py-1 bg-red-500 text-white text-sm rounded hover:bg-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-red-500" aria-label={`Delete ${office.city} office`}>Delete</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-8 p-4 bg-cream border border-border rounded">
        <h3 className="font-bold text-charcoal mb-2">Note:</h3>
        <p className="text-sm text-muted">
          • These changes are currently local only. Database integration is
          required for permanent changes.
          <br />• Changes will appear on the directory page.
        </p>
      </div>
    </div>
  );
}
