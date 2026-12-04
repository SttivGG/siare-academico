import mongoose from 'mongoose';

const materialSchema = new mongoose.Schema({
  owner:{ type:mongoose.Schema.Types.ObjectId, required:true, index:true },
  name:{ type:String, required:true, maxlength:120 },
  pages:{ type:Number, required:true },
  text:{ type:String, required:true, maxlength:30000 }
}, { timestamps:true });

export const Material = mongoose.model('Material', materialSchema);
