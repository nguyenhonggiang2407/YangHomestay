package vn.yang.homestay.android;

import android.app.Application;
import androidx.annotation.NonNull;
import androidx.lifecycle.ViewModel;
import androidx.lifecycle.ViewModelProvider;

public final class YangApplication extends Application {
    ViewModelProvider.Factory modelFactory = new ViewModelProvider.Factory() {
        @NonNull @Override public <T extends ViewModel> T create(@NonNull Class<T> type) {
            if (!type.isAssignableFrom(MainModel.class)) throw new IllegalArgumentException("Unknown screen model");
            return type.cast(new MainModel());
        }
    };
}
