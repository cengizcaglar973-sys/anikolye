package com.anikolye.app;

import android.Manifest;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@CapacitorPlugin(name = "AnikoBle", permissions = {
    @Permission(alias = "bleScan", strings = { Manifest.permission.BLUETOOTH_SCAN }),
    @Permission(alias = "bleConnect", strings = { Manifest.permission.BLUETOOTH_CONNECT }),
    @Permission(alias = "bleLocation", strings = { Manifest.permission.ACCESS_FINE_LOCATION })
})
public class AnikoBlePlugin extends Plugin {
    private static final UUID BATTERY_SERVICE = UUID.fromString("0000180f-0000-1000-8000-00805f9b34fb");
    private static final UUID BATTERY_LEVEL = UUID.fromString("00002a19-0000-1000-8000-00805f9b34fb");
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<String, BluetoothDevice> found = new LinkedHashMap<>();
    private PluginCall pendingCall;
    private BluetoothLeScanner scanner;
    private ScanCallback scanCallback;
    private BluetoothGatt activeGatt;

    @PluginMethod
    public void requestDevice(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (getPermissionState("bleScan") != PermissionState.GRANTED ||
                getPermissionState("bleConnect") != PermissionState.GRANTED) {
                requestPermissionForAliases(new String[]{"bleScan", "bleConnect"}, call, "blePermissionResult");
                return;
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                   getPermissionState("bleLocation") != PermissionState.GRANTED) {
            requestPermissionForAliases(new String[]{"bleLocation"}, call, "blePermissionResult");
            return;
        }
        beginScan(call);
    }

    @PermissionCallback
    private void blePermissionResult(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            ? getPermissionState("bleScan") == PermissionState.GRANTED &&
              getPermissionState("bleConnect") == PermissionState.GRANTED
            : getPermissionState("bleLocation") == PermissionState.GRANTED;
        if (granted) beginScan(call);
        else call.reject("Bluetooth izni verilmedi.");
    }

    private void beginScan(PluginCall call) {
        BluetoothManager manager = (BluetoothManager)getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = manager == null ? null : manager.getAdapter();
        if (adapter == null || !adapter.isEnabled()) { call.reject("Bluetooth kapalı."); return; }
        scanner = adapter.getBluetoothLeScanner();
        if (scanner == null) { call.reject("BLE taraması desteklenmiyor."); return; }
        pendingCall = call;
        found.clear();
        scanCallback = new ScanCallback() {
            @Override public void onScanResult(int type, ScanResult result) {
                BluetoothDevice d = result.getDevice();
                if (d != null) found.put(d.getAddress(), d);
            }
        };
        try {
            scanner.startScan(scanCallback);
            handler.postDelayed(this::showPicker, 8000);
        } catch (SecurityException e) { call.reject("Bluetooth tarama izni yok."); pendingCall = null; }
    }

    private void showPicker() {
        if (pendingCall == null) return;
        try { scanner.stopScan(scanCallback); } catch (Exception ignored) {}
        List<BluetoothDevice> devices = new ArrayList<>(found.values());
        if (devices.isEmpty()) { pendingCall.reject("Yakında BLE cihazı bulunamadı."); pendingCall = null; return; }
        String[] labels = new String[devices.size()];
        for (int i=0;i<devices.size();i++) {
            BluetoothDevice d=devices.get(i); String n="BLE cihazı";
            try { if (d.getName()!=null) n=d.getName(); } catch (SecurityException ignored) {}
            labels[i]=n+" ("+d.getAddress()+")";
        }
        new AlertDialog.Builder(getActivity()).setTitle("Bluetooth cihazını seç")
            .setItems(labels,(dialog,which)->connect(devices.get(which)))
            .setOnCancelListener(dialog->{ if(pendingCall!=null) pendingCall.reject("Seçim iptal edildi."); pendingCall=null; }).show();
    }

    private void connect(BluetoothDevice device) {
        try {
            activeGatt=device.connectGatt(getContext(),false,new BluetoothGattCallback() {
                @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state) {
                    if(status==BluetoothGatt.GATT_SUCCESS && state==BluetoothProfile.STATE_CONNECTED) g.discoverServices();
                    else if(state==BluetoothProfile.STATE_DISCONNECTED && pendingCall!=null) {
                        pendingCall.reject("Bluetooth bağlantısı kurulamadı."); pendingCall=null; g.close();
                    }
                }
                @Override public void onServicesDiscovered(BluetoothGatt g,int status) {
                    BluetoothGattService svc=g.getService(BATTERY_SERVICE);
                    BluetoothGattCharacteristic ch=svc==null?null:svc.getCharacteristic(BATTERY_LEVEL);
                    if(ch==null) finish(g,status,null); else g.readCharacteristic(ch);
                }
                @Override public void onCharacteristicRead(BluetoothGatt g,BluetoothGattCharacteristic ch,int status) {
                    Integer pct=status==BluetoothGatt.GATT_SUCCESS?ch.getIntValue(BluetoothGattCharacteristic.FORMAT_UINT8,0):null;
                    finish(g,status,pct);
                }
                private void finish(BluetoothGatt g,int status,Integer pct) {
                    JSObject out=new JSObject(); String name="ANİKOLYE";
                    try { if(device.getName()!=null) name=device.getName(); } catch(SecurityException ignored) {}
                    out.put("name",name); out.put("connected",status==BluetoothGatt.GATT_SUCCESS);
                    out.put("batteryPercent",pct==null?org.json.JSONObject.NULL:pct);
                    if(pendingCall!=null) { pendingCall.resolve(out); pendingCall=null; }
                }
            });
        } catch(SecurityException e) { if(pendingCall!=null) pendingCall.reject("Bluetooth bağlantı izni yok."); pendingCall=null; }
    }

    @Override protected void handleOnDestroy() {
        try { if(scanner!=null && scanCallback!=null) scanner.stopScan(scanCallback); } catch(Exception ignored) {}
        if(activeGatt!=null) { try { activeGatt.disconnect(); activeGatt.close(); } catch(Exception ignored) {} }
        super.handleOnDestroy();
    }
}
