import mongoose from 'mongoose';
import { newProgress } from '../../client/src/data/progress.js';

const playerSchema = new mongoose.Schema({
  name:{ type:String, required:true },
  handle:{ type:String, required:true, unique:true },
  passwordHash:{ type:String, required:true, select:false },
  progress:{ type:mongoose.Schema.Types.Mixed, default:newProgress },
  revision:{ type:Number, default:0 },
  receipts:{ type:[String], default:[], select:false }
}, { timestamps:true, minimize:false });

export const Player = mongoose.model('Player', playerSchema);
