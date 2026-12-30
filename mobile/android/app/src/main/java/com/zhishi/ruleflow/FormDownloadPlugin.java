package com.zhishi.ruleflow;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;

@CapacitorPlugin(name="FormDownload")
public class FormDownloadPlugin extends Plugin {
  @PluginMethod
  public void getSdkVersion(PluginCall call) {
    JSObject result = new JSObject();
    result.put("sdkInt", Build.VERSION.SDK_INT);
    call.resolve(result);
  }

  @PluginMethod
  public void save(PluginCall call) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      call.reject("保存至下载目录需要 Android 10 或更高版本。");
      return;
    }
    String file = call.getString("filename", "");
    String data = call.getString("data", "");
    if (!file.matches("(?i)[^/\\\\\\p{Cntrl}]{1,160}\\.(docx|xlsx)") || data.length()> 32*1024*1024) {
      call.reject("请检查文件名、格式和大小。");
      return;
    }
    ContentResolver resolver = getContext().getContentResolver();
    Uri uri = null;
    try {
      byte[] bytes = Base64.decode(data, Base64.NO_WRAP);
      if (bytes.length<4 || bytes[0]!=80 || bytes[1]!=75 || bytes[2]!=3 || bytes[3]!=4) throw new java.io.IOException();
      ContentValues values = new ContentValues();
      values.put(MediaStore.MediaColumns.DISPLAY_NAME,file);
      values.put(MediaStore.MediaColumns.MIME_TYPE,"application/vnd.openxmlformats-officedocument." +
        (file.toLowerCase(Locale.ROOT).endsWith(".docx") ? "wordprocessingml.document" : "spreadsheetml.sheet"));
      values.put(MediaStore.MediaColumns.IS_PENDING,1);
      uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
      if (uri==null) throw new java.io.IOException();
      try (OutputStream out=resolver.openOutputStream(uri,"w")) { out.write(bytes); }
      try (InputStream in=resolver.openInputStream(uri)) {
        byte[] buf=new byte[8192];
        int pos=0,n;
        while ((n=in.read(buf))!=-1) {
          for(int i=0;i<n;i++) if(pos>=bytes.length || bytes[pos++]!=buf[i]) throw new java.io.IOException();
        }
        if(pos!=bytes.length) throw new java.io.IOException();
      }
      values.clear();
      values.put(MediaStore.MediaColumns.IS_PENDING,0);
      if(resolver.update(uri,values,null,null)!=1) throw new java.io.IOException();
      call.resolve();
    } catch(Exception ex) {
      if(uri!=null) try {resolver.delete(uri,null,null);} catch(Exception ignored) {}
      call.reject("未能保存文件，请检查下载目录和可用空间。");
    }
  }
}
