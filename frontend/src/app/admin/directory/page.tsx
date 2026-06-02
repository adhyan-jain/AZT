"use client";

import { useState } from "react";

const defaultDirectory = [
  {
    id: 1,
    city: "जयपुर",
    address: "राज पथ, जयपुर - 302001",
    phone: "+91-141-2345678",
    email: "jaipur@allzonetimes.com",
  },
  {
    id: 2,
    city: "जोधपुर",
    address: "उच्च सड़क, जोधपुर - 342001",
    phone: "+91-291-2345678",
    email: "jodhpur@allzonetimes.com",
  },
  {
    id: 3,
    city: "उदयपुर",
    address: "झील किनारा, उदयपुर - 313001",
    phone: "+91-294-2345678",
    email: "udaipur@allzonetimes.com",
  },
  {
    id: 4,
    city: "अजमेर",
    address: "दरगाह रोड, अजमेर - 305001",
    phone: "+91-145-2345678",
    email: "ajmer@allzonetimes.com",
  },
  {
    id: 5,
    city: "कोटा",
    address: "रेलवे रोड, कोटा - 324001",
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
            <input
              type="text"
              placeholder="City"
              value={newForm.city}
              onChange={(e) => setNewForm({ ...newForm, city: e.target.value })}
              className="px-4 py-2 border border-border rounded"
            />
            <input
              type="text"
              placeholder="Address"
              value={newForm.address}
              onChange={(e) => setNewForm({ ...newForm, address: e.target.value })}
              className="px-4 py-2 border border-border rounded"
            />
            <input
              type="tel"
              placeholder="Phone"
              value={newForm.phone}
              onChange={(e) => setNewForm({ ...newForm, phone: e.target.value })}
              className="px-4 py-2 border border-border rounded"
            />
            <input
              type="email"
              placeholder="Email"
              value={newForm.email}
              onChange={(e) => setNewForm({ ...newForm, email: e.target.value })}
              className="px-4 py-2 border border-border rounded"
            />
          </div>
          <div className="flex gap-2">
            <button onClick={addNewOffice} className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700">Add</button>
            <button onClick={() => setAddingNew(false)} className="px-4 py-2 bg-gray-400 text-white rounded hover:bg-gray-500">Cancel</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAddingNew(true)} className="mb-8 px-6 py-2 bg-newspaper-red text-white rounded hover:bg-red-700">+ Add New Office</button>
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
                  <input type="text" value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} className="px-3 py-2 border border-border rounded" />
                  <input type="text" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="px-3 py-2 border border-border rounded" />
                  <input type="tel" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} className="px-3 py-2 border border-border rounded" />
                  <input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="px-3 py-2 border border-border rounded" />
                </div>
                <div className="flex gap-2">
                  <button onClick={() => saveEdit(office.id)} className="px-3 py-1 bg-green-600 text-white text-sm rounded hover:bg-green-700">Save</button>
                  <button onClick={() => setEditingId(null)} className="px-3 py-1 bg-gray-400 text-white text-sm rounded hover:bg-gray-500">Cancel</button>
                </div>
              </div>
            ) : (
              // View Mode
              <div className="flex justify-between items-start">
                <div className="flex-1">
                  <h3 className="text-lg font-bold text-newspaper-red mb-2">{office.city}</h3>
                  <p className="text-sm text-charcoal mb-1">📍 {office.address}</p>
                  <p className="text-sm text-charcoal mb-1">📞 {office.phone}</p>
                  <p className="text-sm text-charcoal">✉ {office.email}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => startEditing(office)} className="px-3 py-1 bg-newspaper-red text-white text-sm rounded hover:bg-red-700">Edit</button>
                  <button onClick={() => deleteOffice(office.id)} className="px-3 py-1 bg-red-500 text-white text-sm rounded hover:bg-red-600">Delete</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-8 p-4 bg-cream border border-border rounded">
        <h3 className="font-bold text-charcoal mb-2">नोट:</h3>
        <p className="text-sm text-muted">
          • यह परिवर्तन अभी लोकल है। स्थायी परिवर्तन के लिए डेटाबेस एकीकरण की
          आवश्यकता है।
          <br />• निर्देशिका पृष्ठ पर परिवर्तन दिखाई देंगे।
        </p>
      </div>
    </div>
  );
}
