const mongoose = require('mongoose');
const { Schema } = mongoose;

const userSchema = new Schema({
  name: { type: String, trim: true, maxlength: 60, required: true },
  // Exactly one of email / mobile is set at registration (sparse unique indexes).
  email: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
  mobile: { type: String, trim: true, unique: true, sparse: true },
  passwordHash: { type: String, required: true },
  lang: { type: String, enum: ['en', 'kn'], default: 'en' },
  location: { name: String, lat: Number, lon: Number },
  plotsSetupDone: { type: Boolean, default: false },
  pushSubs: [{ endpoint: String, keys: { p256dh: String, auth: String } }],
}, { timestamps: true });

const plotSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, trim: true, maxlength: 60, required: true },
  acres: { type: Number, min: 0, max: 100000 },
  order: { type: Number, default: 0 },
}, { timestamps: true });

// One row per planned spray or fertiliser (fertigation) application.
const taskSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  plot: { type: Schema.Types.ObjectId, ref: 'Plot', required: true, index: true },
  kind: { type: String, enum: ['spray', 'fert'], required: true },
  name: { type: String, trim: true, maxlength: 1000, required: true },
  // Multiple products can be recorded for one spray/fertiliser application.
  products: { type: [String], default: [] },
  // Actual purchase bill amount associated with this application (INR).
  billAmount: { type: Number, min: 0, default: 0 },
  date: { type: String, required: true }, // YYYY-MM-DD, farm time zone
  note: { type: String, trim: true, maxlength: 300, default: '' },
  status: { type: String, enum: ['pending', 'done', 'skipped'], default: 'pending' },
  doneAt: Date,
  // date string on which each reminder was last sent (avoids duplicates)
  reminders: {
    onDay: String, dayBefore: String, evening: String, overdue: String,
  },
}, { timestamps: true });
taskSchema.index({ user: 1, status: 1, date: 1 });

// Everything the farmer does is recorded here, in structured form so the app
// can show it in either language.
// Other farm expenses such as labour, pruning, transport, equipment and repairs.
const expenseSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  plot: { type: Schema.Types.ObjectId, ref: 'Plot', default: null, index: true },
  category: { type: String, trim: true, maxlength: 50, required: true },
  description: { type: String, trim: true, maxlength: 300, required: true },
  workers: { type: Number, min: 0, max: 100000, default: 0 },
  workDays: { type: Number, min: 0, max: 100000, default: 0 },
  amount: { type: Number, min: 0, required: true },
  paymentStatus: { type: String, enum: ['paid', 'pending'], default: 'paid' },
  date: { type: String, required: true },
  note: { type: String, trim: true, maxlength: 300, default: '' },
}, { timestamps: true });
expenseSchema.index({ user: 1, date: -1 });

const activitySchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true },
  plotName: String,
  kind: String,
  name: String,
  date: String,
  at: { type: Date, default: Date.now },
});
activitySchema.index({ user: 1, at: -1 });

const aiLogSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  mode: { type: String, enum: ['product', 'disease'], required: true },
  query: { type: String, maxlength: 400, default: '' },
  hadPhoto: Boolean,
  plotName: String,
  lang: String,
  answer: { type: String, required: true },
  at: { type: Date, default: Date.now },
});
aiLogSchema.index({ user: 1, at: -1 });

module.exports = {
  User: mongoose.model('User', userSchema),
  Plot: mongoose.model('Plot', plotSchema),
  Task: mongoose.model('Task', taskSchema),
  Expense: mongoose.model('Expense', expenseSchema),
  Activity: mongoose.model('Activity', activitySchema),
  AiLog: mongoose.model('AiLog', aiLogSchema),
};
